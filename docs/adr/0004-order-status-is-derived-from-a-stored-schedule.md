# 4. Order status is derived from a stored schedule

Status: accepted, 22 Dec 2026

## Decision

Placing an order writes the time of every future step: accepted, preparing, out for delivery, delivered. The status is the latest step whose time has passed. Cancelling sets `cancelled_at`, which wins over the schedule.

The simulator runs faster than real life and every order says so (`simulated: true`).

## Why

The live link has to work unattended until 31 January on a free tier that sleeps. A background worker would miss transitions while the app is asleep. A stored schedule cannot fall behind, needs no cron job, and gives the same answer to every reader.

## Cost

A real kitchen does not follow a schedule. With real restaurants, their events would write these timestamps and the reading side would stay the same.
