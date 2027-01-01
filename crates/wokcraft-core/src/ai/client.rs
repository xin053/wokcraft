use std::time::Duration;

use chrono::Utc;
use reqwest::header::{AUTHORIZATION, CONTENT_TYPE, HeaderMap, HeaderValue};
use serde_json::{Value, json};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{AiProviderProfile, ChatMessage, ConceptCard, RecipeDetail, UserProfile};

/// Optional cooking context injected into the AI Sous-Chef system prompt.
#[derive(Debug, Default, Clone)]
pub struct SousChefContext {
    pub recipe: Option<RecipeDetail>,
    pub concept: Option<ConceptCard>,
    pub user_profile: Option<UserProfile>,
    pub pantry_summary: Vec<String>,
}

/// Rust-side BYOK HTTP client supporting `openai_compat`, `anthropic`, `gemini`, and `ollama`.
/// Redirects are explicitly disabled to prevent leaking Authorization/API-key headers cross-origin.
pub struct AiClient {
    http: reqwest::Client,
}

impl Default for AiClient {
    fn default() -> Self {
        Self::new()
    }
}

impl AiClient {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(60))
            .connect_timeout(Duration::from_secs(10))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self { http }
    }

    /// Sends a multi-turn cooking assistant request to the active BYOK provider.
    pub async fn chat(
        &self,
        profile: &AiProviderProfile,
        api_key: Option<&str>,
        history: &[ChatMessage],
        user_message: &str,
        context: &SousChefContext,
    ) -> AppResult<ChatMessage> {
        let trimmed_msg = user_message.trim();
        if trimmed_msg.is_empty() {
            return Err(AppError::ValidationFailed {
                field: "message".to_string(),
                message: "chat message cannot be empty".to_string(),
            });
        }

        let requires_key = profile.provider_type != "ollama";
        let clean_key = api_key.map(str::trim).filter(|k| !k.is_empty());
        if requires_key && clean_key.is_none() {
            return Err(AppError::OfflineUnavailable {
                feature: format!(
                    "AI 副厨未配置 {} 的 API Key，请先在设置页填入 Key 或切换至本地 Ollama 离线模型",
                    profile.display_name
                ),
            });
        }

        let system_prompt = build_system_prompt(context);
        let reply_text = match profile.provider_type.as_str() {
            "openai_compat" => {
                self.call_openai_compat(profile, clean_key, &system_prompt, history, trimmed_msg)
                    .await?
            }
            "anthropic" => {
                self.call_anthropic(profile, clean_key, &system_prompt, history, trimmed_msg)
                    .await?
            }
            "gemini" => {
                self.call_gemini(profile, clean_key, &system_prompt, history, trimmed_msg)
                    .await?
            }
            "ollama" => {
                self.call_ollama(profile, &system_prompt, history, trimmed_msg)
                    .await?
            }
            other => {
                return Err(AppError::ValidationFailed {
                    field: "provider_type".to_string(),
                    message: format!("unsupported AI provider type: {other}"),
                });
            }
        };

        let referenced_recipes = extract_card_refs(&reply_text, "recipe");
        let referenced_concepts = extract_card_refs(&reply_text, "concept");

        Ok(ChatMessage {
            id: Uuid::now_v7().to_string(),
            role: "assistant".to_string(),
            content: reply_text,
            created_at: Utc::now().to_rfc3339(),
            referenced_recipes: if referenced_recipes.is_empty() {
                None
            } else {
                Some(referenced_recipes)
            },
            referenced_concepts: if referenced_concepts.is_empty() {
                None
            } else {
                Some(referenced_concepts)
            },
        })
    }

    /// Lightweight connectivity check for a configured provider profile.
    pub async fn test_provider(
        &self,
        profile: &AiProviderProfile,
        api_key: Option<&str>,
    ) -> AppResult<String> {
        let msg = self
            .chat(
                profile,
                api_key,
                &[],
                "请用一句不超过20字的话确认连接成功。",
                &SousChefContext::default(),
            )
            .await?;
        Ok(msg.content)
    }

    async fn call_openai_compat(
        &self,
        profile: &AiProviderProfile,
        api_key: Option<&str>,
        system_prompt: &str,
        history: &[ChatMessage],
        user_message: &str,
    ) -> AppResult<String> {
        let base = profile.base_url.trim_end_matches('/');
        let url = if base.ends_with("/chat/completions") {
            base.to_string()
        } else {
            format!("{base}/chat/completions")
        };

        let mut headers = HeaderMap::new();
        headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        if let Some(key) = api_key {
            let mut val = HeaderValue::from_str(&format!("Bearer {key}")).map_err(|_| {
                AppError::ValidationFailed {
                    field: "api_key".to_string(),
                    message: "API key contains invalid header characters".to_string(),
                }
            })?;
            val.set_sensitive(true);
            headers.insert(AUTHORIZATION, val);
        }

        let mut messages = vec![json!({ "role": "system", "content": system_prompt })];
        for msg in history.iter().rev().take(12).rev() {
            if msg.role == "user" || msg.role == "assistant" {
                messages.push(json!({ "role": msg.role, "content": msg.content }));
            }
        }
        messages.push(json!({ "role": "user", "content": user_message }));

        let body = json!({
            "model": profile.model_id,
            "messages": messages,
            "temperature": 0.4
        });

        let resp = self
            .http
            .post(&url)
            .headers(headers)
            .json(&body)
            .send()
            .await
            .map_err(|err| map_transport_error(&profile.display_name, err))?;

        let status = resp.status();
        let data: Value = resp.json().await.map_err(|err| AppError::AiProviderError {
            provider: profile.display_name.clone(),
            status: Some(status.as_u16()),
            message: format!("failed to parse JSON response: {err}"),
        })?;

        if !status.is_success() {
            let msg = data
                .pointer("/error/message")
                .and_then(Value::as_str)
                .unwrap_or("upstream provider returned an error")
                .to_string();
            return Err(AppError::AiProviderError {
                provider: profile.display_name.clone(),
                status: Some(status.as_u16()),
                message: msg,
            });
        }

        data.pointer("/choices/0/message/content")
            .and_then(Value::as_str)
            .map(ToString::to_string)
            .ok_or_else(|| AppError::AiProviderError {
                provider: profile.display_name.clone(),
                status: Some(status.as_u16()),
                message: "empty assistant message in provider response".to_string(),
            })
    }

    async fn call_anthropic(
        &self,
        profile: &AiProviderProfile,
        api_key: Option<&str>,
        system_prompt: &str,
        history: &[ChatMessage],
        user_message: &str,
    ) -> AppResult<String> {
        let base = if profile.base_url.trim().is_empty() {
            "https://api.anthropic.com/v1"
        } else {
            profile.base_url.trim_end_matches('/')
        };
        let url = if base.ends_with("/messages") {
            base.to_string()
        } else {
            format!("{base}/messages")
        };

        let key = api_key.ok_or_else(|| AppError::OfflineUnavailable {
            feature: "Anthropic API Key 未配置".to_string(),
        })?;
        let mut headers = HeaderMap::new();
        headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        headers.insert("anthropic-version", HeaderValue::from_static("2023-06-01"));
        let mut key_val = HeaderValue::from_str(key).map_err(|_| AppError::ValidationFailed {
            field: "api_key".to_string(),
            message: "API key contains invalid header characters".to_string(),
        })?;
        key_val.set_sensitive(true);
        headers.insert("x-api-key", key_val);

        let mut messages = Vec::new();
        for msg in history.iter().rev().take(12).rev() {
            if msg.role == "user" || msg.role == "assistant" {
                messages.push(json!({ "role": msg.role, "content": msg.content }));
            }
        }
        messages.push(json!({ "role": "user", "content": user_message }));

        let body = json!({
            "model": profile.model_id,
            "max_tokens": 1024,
            "system": system_prompt,
            "messages": messages
        });

        let resp = self
            .http
            .post(&url)
            .headers(headers)
            .json(&body)
            .send()
            .await
            .map_err(|err| map_transport_error(&profile.display_name, err))?;

        let status = resp.status();
        let data: Value = resp.json().await.map_err(|err| AppError::AiProviderError {
            provider: profile.display_name.clone(),
            status: Some(status.as_u16()),
            message: format!("failed to parse Anthropic response: {err}"),
        })?;

        if !status.is_success() {
            let msg = data
                .pointer("/error/message")
                .and_then(Value::as_str)
                .unwrap_or("Anthropic API error")
                .to_string();
            return Err(AppError::AiProviderError {
                provider: profile.display_name.clone(),
                status: Some(status.as_u16()),
                message: msg,
            });
        }

        data.pointer("/content/0/text")
            .and_then(Value::as_str)
            .map(ToString::to_string)
            .ok_or_else(|| AppError::AiProviderError {
                provider: profile.display_name.clone(),
                status: Some(status.as_u16()),
                message: "empty text content in Anthropic response".to_string(),
            })
    }

    async fn call_gemini(
        &self,
        profile: &AiProviderProfile,
        api_key: Option<&str>,
        system_prompt: &str,
        history: &[ChatMessage],
        user_message: &str,
    ) -> AppResult<String> {
        let base = if profile.base_url.trim().is_empty() {
            "https://generativelanguage.googleapis.com/v1beta"
        } else {
            profile.base_url.trim_end_matches('/')
        };
        let url = format!("{base}/models/{}:generateContent", profile.model_id);

        let key = api_key.ok_or_else(|| AppError::OfflineUnavailable {
            feature: "Gemini API Key 未配置".to_string(),
        })?;
        let mut headers = HeaderMap::new();
        headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        let mut key_val = HeaderValue::from_str(key).map_err(|_| AppError::ValidationFailed {
            field: "api_key".to_string(),
            message: "API key contains invalid header characters".to_string(),
        })?;
        key_val.set_sensitive(true);
        headers.insert("x-goog-api-key", key_val);

        let mut contents = Vec::new();
        for msg in history.iter().rev().take(12).rev() {
            if msg.role == "user" || msg.role == "assistant" {
                let g_role = if msg.role == "assistant" {
                    "model"
                } else {
                    "user"
                };
                contents.push(json!({
                    "role": g_role,
                    "parts": [{ "text": msg.content }]
                }));
            }
        }
        contents.push(json!({
            "role": "user",
            "parts": [{ "text": user_message }]
        }));

        let body = json!({
            "systemInstruction": {
                "parts": [{ "text": system_prompt }]
            },
            "contents": contents
        });

        let resp = self
            .http
            .post(&url)
            .headers(headers)
            .json(&body)
            .send()
            .await
            .map_err(|err| map_transport_error(&profile.display_name, err))?;

        let status = resp.status();
        let data: Value = resp.json().await.map_err(|err| AppError::AiProviderError {
            provider: profile.display_name.clone(),
            status: Some(status.as_u16()),
            message: format!("failed to parse Gemini response: {err}"),
        })?;

        if !status.is_success() {
            let msg = data
                .pointer("/error/message")
                .and_then(Value::as_str)
                .unwrap_or("Gemini API error")
                .to_string();
            return Err(AppError::AiProviderError {
                provider: profile.display_name.clone(),
                status: Some(status.as_u16()),
                message: msg,
            });
        }

        data.pointer("/candidates/0/content/parts/0/text")
            .and_then(Value::as_str)
            .map(ToString::to_string)
            .ok_or_else(|| AppError::AiProviderError {
                provider: profile.display_name.clone(),
                status: Some(status.as_u16()),
                message: "empty candidate text in Gemini response".to_string(),
            })
    }

    async fn call_ollama(
        &self,
        profile: &AiProviderProfile,
        system_prompt: &str,
        history: &[ChatMessage],
        user_message: &str,
    ) -> AppResult<String> {
        let base = if profile.base_url.trim().is_empty() {
            "http://127.0.0.1:11434"
        } else {
            profile.base_url.trim_end_matches('/')
        };
        let url = format!("{base}/api/chat");

        let mut messages = vec![json!({ "role": "system", "content": system_prompt })];
        for msg in history.iter().rev().take(12).rev() {
            if msg.role == "user" || msg.role == "assistant" {
                messages.push(json!({ "role": msg.role, "content": msg.content }));
            }
        }
        messages.push(json!({ "role": "user", "content": user_message }));

        let body = json!({
            "model": profile.model_id,
            "messages": messages,
            "stream": false
        });

        let resp = self
            .http
            .post(&url)
            .json(&body)
            .send()
            .await
            .map_err(|err| map_transport_error(&profile.display_name, err))?;

        let status = resp.status();
        let data: Value = resp.json().await.map_err(|err| AppError::AiProviderError {
            provider: profile.display_name.clone(),
            status: Some(status.as_u16()),
            message: format!("failed to parse Ollama response: {err}"),
        })?;

        if !status.is_success() {
            let msg = data
                .get("error")
                .and_then(Value::as_str)
                .unwrap_or("Ollama local server error")
                .to_string();
            return Err(AppError::AiProviderError {
                provider: profile.display_name.clone(),
                status: Some(status.as_u16()),
                message: msg,
            });
        }

        data.pointer("/message/content")
            .and_then(Value::as_str)
            .map(ToString::to_string)
            .ok_or_else(|| AppError::AiProviderError {
                provider: profile.display_name.clone(),
                status: Some(status.as_u16()),
                message: "empty content in Ollama response".to_string(),
            })
    }
}

pub fn build_system_prompt(ctx: &SousChefContext) -> String {
    let mut prompt = String::from(
        "你是 WokCraft（灶艺）的内置中餐 AI 副厨。请严格遵守以下原则：\n\
         1. 原理先行：回答任何做菜疑问时，先简明阐释底层科学机理（温度/水分/蛋白变性/美拉德反应/调味平衡），再给出可量化且带感官信号（颜色、声响、冒泡、香气）的实操步骤。\n\
         2. 卡片引用：提到已知菜谱或烹饪原理时，可使用 [[recipe:<id>]] 或 [[concept:<id>]] 标记，方便前端渲染可点击卡片。\n\
         3. 食品安全红线：涉及四季豆/豆角必须彻底煮熟、生熟砧板分离、热油起火严禁泼冷水（应盖锅盖窒息灭火）时，必须给出醒目警示。\n",
    );

    if let Some(ref profile) = ctx.user_profile {
        prompt.push_str(&format!(
            "\n当前用户档案：学习路径={}，定级={}级，常规份量={}人份",
            profile.active_track_id, profile.assessed_level, profile.household_servings
        ));
        if !profile.dietary_restrictions.is_empty() {
            prompt.push_str(&format!(
                "，忌口/过敏原：{}",
                profile.dietary_restrictions.join("、")
            ));
        }
        prompt.push('\n');
    }

    if !ctx.pantry_summary.is_empty() {
        prompt.push_str(&format!(
            "当前冰箱/厨房库存：{}\n",
            ctx.pantry_summary.join("、")
        ));
    }

    if let Some(ref recipe) = ctx.recipe {
        prompt.push_str(&format!(
            "\n当前正在查看的菜谱：{} ([[recipe:{}]]，难度{}星，核心原理：{})\n",
            recipe.summary.title,
            recipe.summary.id,
            recipe.summary.difficulty,
            recipe.summary.principle_summary
        ));
    }

    if let Some(ref concept) = ctx.concept {
        prompt.push_str(&format!(
            "\n当前关联原理卡片：{} ([[concept:{}]] — {})\n",
            concept.title, concept.id, concept.summary
        ));
    }

    prompt
}

/// Extracts `[[kind:id]]` references (e.g., `[[recipe:yuxiang-rousi]]`) from assistant text.
pub fn extract_card_refs(text: &str, kind: &str) -> Vec<String> {
    let prefix = format!("[[{kind}:");
    let mut refs = Vec::new();
    let mut cursor = text;
    while let Some(start) = cursor.find(&prefix) {
        let after = &cursor[start + prefix.len()..];
        if let Some(end) = after.find("]]") {
            let id = after[..end].trim();
            if !id.is_empty() && !refs.iter().any(|existing| existing == id) {
                refs.push(id.to_string());
            }
            cursor = &after[end + 2..];
        } else {
            break;
        }
    }
    refs
}

fn map_transport_error(provider: &str, err: reqwest::Error) -> AppError {
    if err.is_connect() || err.is_timeout() {
        AppError::OfflineUnavailable {
            feature: format!(
                "无法连接到 {provider}（网络离线或本地服务未启动），核心离线学习功能仍可正常使用"
            ),
        }
    } else {
        AppError::AiProviderError {
            provider: provider.to_string(),
            status: err.status().map(|s| s.as_u16()),
            message: err.to_string(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_recipe_and_concept_card_references() {
        let reply = "建议先复习 [[concept:hot-wok-cold-oil]]，再尝试 [[recipe:yuxiang-rousi]] 和 [[recipe:qingjiao-rousi]]。";
        assert_eq!(
            extract_card_refs(reply, "concept"),
            vec!["hot-wok-cold-oil"]
        );
        assert_eq!(
            extract_card_refs(reply, "recipe"),
            vec!["yuxiang-rousi", "qingjiao-rousi"]
        );
    }
}
