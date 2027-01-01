"""Aggregated curated dataset entry point for WokCraft (灶艺) ETL."""

from __future__ import annotations

from curated_catalog import (
    ATTRIBUTIONS,
    CONCEPTS,
    COOKWARE,
    FLAVOR_MATRICES,
    INGREDIENTS,
    LEARNING_TRACKS,
    SKILL_NODES,
    SUBSTITUTIONS,
    TROUBLESHOOTING_CASES,
)
from curated_recipes_part1 import RECIPES_PART_1
from curated_recipes_part2 import RECIPES_PART_2

RECIPES = [*RECIPES_PART_1, *RECIPES_PART_2]

__all__ = [
    "ATTRIBUTIONS",
    "CONCEPTS",
    "COOKWARE",
    "FLAVOR_MATRICES",
    "INGREDIENTS",
    "LEARNING_TRACKS",
    "RECIPES",
    "SKILL_NODES",
    "SUBSTITUTIONS",
    "TROUBLESHOOTING_CASES",
]
