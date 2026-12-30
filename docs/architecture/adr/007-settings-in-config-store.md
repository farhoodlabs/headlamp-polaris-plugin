# ADR-007: Keep Settings in Headlamp's ConfigStore

**Status:** Accepted
**Date:** 2026-12-30
**Deciders:** Plugin maintainers

## Context

[ADR-004](004-localstorage-settings.md) stored settings in `localStorage` under the plugin's own keys. Headlamp's settings page has Save and Cancel buttons and stores the values itself, so there were two copies. Every keystroke took effect before Save, and Cancel only reset the form.

## Decision

Use Headlamp's `ConfigStore` as the only place for settings. The settings component only calls `onDataChange`, and Headlamp stores the values on Save. The plugin reads them with `ConfigStore.useConfig()`, so changes apply at once.

Values stored by versions up to 1.0.x are still read when there is no saved setting, but never written.

## Consequences

### Positive

- Save and Cancel do what they say
- No polling of `localStorage` for changes

### Negative

- The key of the store must be the package name, `headlamp-polaris`. Renaming the package would lose the settings

### Neutral

- Headlamp keeps the store in the browser, so settings are still per user and browser
