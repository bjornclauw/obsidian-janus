---
title: How should the OpenUI error card show validation errors?
summary: Choose how a broken OpenUI block explains schema errors without taking over the note
status: resolved
type: choice
topic: ui
options:
  - Compact with expandable details
  - Full error list
  - One error at a time
sketches:
  - ../sketches/01-error-card-compact.html
  - ../sketches/01-error-card-list.html
  - ../sketches/01-error-card-stepper.html
created: 2026-12-04
updated: 2026-12-04
---

# How should the OpenUI error card show validation errors?

## Question

A note author pastes an OpenUI program and a field is wrong. The card should show where the
error is and how to fix it, while staying a block inside the note rather than a full-screen
error page. What should it look like?

## Why it matters

The compact card keeps the note quiet and shows the first fix, but later errors stay behind
a disclosure. The full list lets someone fix several errors in one pass, but it is taller and
competes with the note content. The stepper is easiest to read on a narrow note, but it makes
a multi-error program slower to repair.

## Answer
Compact with expandable details
