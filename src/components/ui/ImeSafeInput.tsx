import { useRef } from 'react';
import type {
  ChangeEvent,
  CompositionEvent,
  HTMLInputTypeAttribute,
  KeyboardEvent,
  Ref,
} from 'react';

export interface ImeSafeInputProps {
  as?: 'input' | 'textarea';
  value: string;
  onChange: (value: string) => void;
  onSubmit?: (value: string) => void;
  submitOnEnter?: boolean;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  rows?: number;
  id?: string;
  name?: string;
  type?: HTMLInputTypeAttribute;
  autoComplete?: string;
  autoFocus?: boolean;
  maxLength?: number;
  ariaLabel?: string;
  className?: string;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  inputRef?: Ref<HTMLInputElement | HTMLTextAreaElement>;
}

const BASE_FIELD_CLASS =
  'w-full rounded-xl border border-stone-300/90 bg-white/95 px-3.5 py-2 text-sm text-stone-900 ' +
  'placeholder:text-stone-400 transition-colors ' +
  'focus-visible:border-orange-500 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-orange-500/35 ' +
  'disabled:cursor-not-allowed disabled:opacity-60 ' +
  'dark:border-stone-700 dark:bg-stone-900/90 dark:text-stone-100 dark:placeholder:text-stone-500 ' +
  'dark:focus-visible:border-orange-400 dark:focus-visible:outline-orange-400/35';

export function ImeSafeInput({
  as = 'input',
  value,
  onChange,
  onSubmit,
  submitOnEnter = true,
  placeholder,
  disabled = false,
  readOnly = false,
  rows = 3,
  id,
  name,
  type = 'text',
  autoComplete,
  autoFocus,
  maxLength,
  ariaLabel,
  className = '',
  onKeyDown,
  inputRef,
}: ImeSafeInputProps) {
  const isComposingRef = useRef(false);

  const handleCompositionStart = (
    _event: CompositionEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    isComposingRef.current = true;
  };

  const handleCompositionEnd = (
    _event: CompositionEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    isComposingRef.current = false;
  };

  const handleChange = (
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    onChange(event.target.value);
  };

  const handleKeyDown = (
    event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;

    // Guard against Chinese/CJK IME candidate-selection Enter presses
    if (
      isComposingRef.current ||
      event.nativeEvent.isComposing ||
      event.keyCode === 229
    ) {
      return;
    }

    if (event.key !== 'Enter' || !submitOnEnter || !onSubmit) {
      return;
    }

    if (as === 'textarea' && event.shiftKey) {
      return;
    }

    event.preventDefault();
    onSubmit(value);
  };

  const combinedClassName = [BASE_FIELD_CLASS, className].filter(Boolean).join(' ');

  if (as === 'textarea') {
    return (
      <textarea
        ref={inputRef as Ref<HTMLTextAreaElement>}
        id={id}
        name={name}
        value={value}
        rows={rows}
        placeholder={placeholder}
        disabled={disabled}
        readOnly={readOnly}
        autoFocus={autoFocus}
        maxLength={maxLength}
        aria-label={ariaLabel}
        className={`${combinedClassName} resize-y`}
        onChange={handleChange}
        onCompositionStart={handleCompositionStart}
        onCompositionEnd={handleCompositionEnd}
        onKeyDown={handleKeyDown}
      />
    );
  }

  return (
    <input
      ref={inputRef as Ref<HTMLInputElement>}
      id={id}
      name={name}
      type={type}
      value={value}
      placeholder={placeholder}
      disabled={disabled}
      readOnly={readOnly}
      autoComplete={autoComplete}
      autoFocus={autoFocus}
      maxLength={maxLength}
      aria-label={ariaLabel}
      className={combinedClassName}
      onChange={handleChange}
      onCompositionStart={handleCompositionStart}
      onCompositionEnd={handleCompositionEnd}
      onKeyDown={handleKeyDown}
    />
  );
}
