# Testing Methodology and Evaluation — Sprint 5

## Notebook-ready section

We revised our evaluation to compare two tracking methods using random assignment and independent use. Group 1 records purchases and income, while Group 2 updates the current balance directly. Participants will be randomly assigned before testing using a coin toss or shuffled assignment list, and the assignment will be recorded outside the app. Both groups will use the same app version, study duration and financial scenarios, with similar Android/iOS representation where recruitment allows.

The initial session will use unaided tasks rather than a guided demonstration. We will give participants financial goals without telling them which controls to press. We will record completion, time, incorrect results and help requested. Any assistance will be documented. These observations will provide usability evidence but will not be presented as independent everyday behavior.

After setup, participants will use their assigned method independently for a proposed seven-day period. The main comparison will use existing saved purchase, income and balance-check-in timestamps to count days with recorded balance-maintenance activity. Imported history and the initial setup day will be excluded. We will compare days with activity rather than raw entry counts, because purchase logging naturally creates more records than balance updates. Any observed/help sessions during the independent period will be recorded separately and excluded from the primary comparison.

Our hypothesis is that participants assigned to direct balance updates will record balance-maintenance activity on more independent-use days than those assigned to purchase logging. We will analyze participants in their original assigned group, document method changes, include non-returning participants as zero only when an end-of-study record check was completed, and report missing data separately. Confidence and ease-of-use ratings will supplement task performance and recorded behavior.

Follow-up interviews will ask participants to explain specific actions or gaps visible in their records. Each finding will connect the supporting observation or counts to an interpretation and a design decision. Small samples will be described as exploratory. Comparisons with earlier sprints will be historical context, not A/B testing.

The app currently has no dedicated behavioral analytics. Existing saved activity can show recorded financial actions, but cannot establish screen visits, sessions without updates, unrecorded spending, comprehension, or complete retention. Edited/deleted entries and device-clock errors can also affect these records. This approach improves our experiment and interview methods while leaving that part of the instructor's system-telemetry expectation only partially addressed; we will state this limitation explicitly.

## Interview flow and moderator guide

### Before recruiting

- Agree on study dates and a feasible participant target; do not claim the instructor prescribed the proposed seven-day period or a specific sample size.
- Randomly assign participants, record the assignment before use, and retain it for analysis. Participants do not self-select their experimental group.
- Keep a separate research sheet with participant code, assigned group, Android/iOS, new/existing-user status, study start/end, help-session intervals, completion status and method changes. Avoid unnecessary personal or financial details.
- Ask permission to inspect the minimum existing activity information needed for the study. Do not ask for bank credentials. Existing app records are financial records, not anonymous research telemetry.

### Initial session: unassisted use

1. Ask how the participant currently checks affordability and obtain a 1–5 baseline confidence rating.
2. State the assigned method. Give fictional starting information: $1,000 balance, $600 monthly rent due next week, $100 fixed savings reserve and payday in two weeks. Ask the participant to set up the app without demonstrating navigation.
3. Ask whether a $295 purchase fits and whether a $305 purchase fits. Ask the participant to explain the amount and its time window; initial Safe to Spend is $300.
4. Give the same scenarios to both groups: receive $500 (bank balance $1,500); spend $25 (bank balance $1,475); correct that purchase to $20 (bank balance $1,480). Group 1 logs/edits activity; Group 2 replaces the balance. Expected Safe to Spend values are $800, $775 and $780. These are moderator answer keys, not instructions naming controls.
5. Ask the participant to close and reopen the app and check their information. Record task completion, timing, errors, predicted versus actual results and assistance.
6. Save optional feature tasks (bills, savings, CSV, irregular planning and plan review) for a separately reported usability check so they do not change the main comparison's starting conditions.

### Independent period

Ask participants to use the assigned method normally, without live observation or step-by-step reminders. Use consistent contact across groups. If a participant asks for help, record when and what help was given. Keep staged/demo financial records separate from any everyday-use records, and agree on the independent period's start after initial tasks. Never describe self-reported use as application-recorded behavior.

### Follow-up

Check the existing saved activity for the agreed observation window and exclude imported rows (`historyOnly`), onboarding and identified guided/demo periods. Count distinct 24-hour study-day bins after the setup day with a purchase, income or balance-check-in record. Review gaps neutrally: "What was happening during this period?" Ask what felt confusing and obtain confidence/ease ratings using the same scales. Record missing follow-up as missing data rather than assuming no use. Track which records belong to staged tasks before calculating outcomes.

## Quantitative reporting sheet

For each group report assigned participants, completed follow-ups, missing follow-ups, platform distribution, method changes, median task time, task completion/error counts, and mean/median days with recorded balance-maintenance activity. Report numerators and denominators for percentages. Present confidence changes separately. Small groups and missing/deleted records limit conclusions; do not claim population-level superiority or measured full-app retention.

Example finding format: **[observed action or recorded usage count] → [supporting participant codes / denominator] → [cautious interpretation] → [design change or new question]**. Fill these with real results after testing; no example should be presented as a completed finding.

## Scope

This document changes research methods and interview tasks only. It does not add analytics, experiment assignment, consent prompts, session tracking, or new data collection to the application. Widgets and bill reminders are outside this evaluation. Android and iOS are the two supported platforms.
