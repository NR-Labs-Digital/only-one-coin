# Teacher Portal Redesign (PR 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign every docente portal screen except the login around one visual language — a dark header with the next class and its doors — on top of today's account model.

**Architecture:** One small API addition (the confirmed-student count per module run on `/teaching/class-groups`), one pure schedule module in `apps/app/src/lib/docente/` that derives "now / next / this week" from the class groups (Lima time handed down from the server), and a handful of shared docente components (`components/docente/`) that every screen composes. Behaviour of grades, registers, actas and tools is untouched — this is layout. The backoffice keeps its look: shared components get a docente variant, never a restyle.

**Tech Stack:** Next.js App Router (server components + client islands), next-intl (`bo` namespace, three locales), Tailwind v4, shadcn/ui primitives in `components/ui`, Vitest; Fastify + Zod + Drizzle on the API.

**Spec:** `docs/superpowers/specs/2026-11-30-teacher-portal-redesign-design.md` (section "Redesign"). The shared account with profiles was dropped on 30/11/2026: one portal account per teacher, as today.

## Global Constraints

- Work in the worktree `/home/miguel/projects/only-one-coin-teacher-portal`, branch `feat/teacher-portal-revamp` (it already carries the closed view, the progression removal, the calendar rename and the class tools — keep them).
- Zero UI strings in `.ts/.tsx`; every new key in `apps/app/src/messages/backoffice/{es-PE,pt-BR,en}.json` under `bo`, same structure in the three files. Edit the JSON with a script that round-trips `json.dumps(..., ensure_ascii=False, indent=2) + '\n'` (the files are exactly that format).
- Never run Prettier on a whole file (no project config — it rewrites quotes/semicolons).
- Layout: `AutoGrid` or container queries (`@4xl/page:`), never viewport breakpoints for content; tables become lists under 48rem (`TableShell columns=`); `min-h-tap` touch targets; dialogs come from `components/ui/dialog.tsx` (bottom sheet on phones).
- (?) help on what is not obvious (`HelpHint`, `bo.help.*_what/_how`), per `.claude/skills/screen-help/SKILL.md`.
- Never a rule number in code: the pass mark is `passingGrade` from `getPlatformSettings()`.
- Times shown are Lima (`America/Lima`); "today/now" is computed on the server with `isoToLimaDateTime(new Date().toISOString())` and passed as props.
- Links to Google go through `safeMeetUrl` / `safeClassroomLinks` / `parseClassLink(raw, 'drive')` from `lib/backoffice/class-links.ts` before becoming `href`.
- Dark header colours: background `bg-sidebar` (the brand navy `--sidebar: #13224b` in `globals.css`; do not add a hex), label `text-brand-yellow`, primary action `bg-brand-blue`, secondary actions translucent white (`bg-white/10 border-white/20 text-white`).
- Commits in English, conventional prefix, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Verification commands: app `cd apps/app && npx tsc --noEmit && npx eslint <paths> && npx vitest run`; api `cd apps/api && npx vitest run <files>`; integration per the memory note (podman netns) — see Task 1.

## Review Focus

1. A teacher whose only class groups are finished, or whose running group has no dates → the Inicio hero shows the "no active courses" state, the week is empty, no crash, registers and actas still render. (Task 2 test `nextClass returns null without dated running groups`; Task 4 renders it.)
2. A class in progress right now (start ≤ now < end, Lima) → hero says "Ahora" and the Meet button leads; at exactly the end minute it moves to the next class. (Task 2 tests `now inside a slot`, `end minute is not now`.)
3. Meet or Classroom missing, or pasted with a non-Google host → no dead or unsafe `href`; the primary button falls back to "Abrir el aula". (Task 3 test `primary falls back to open class`.)
4. Two runs with slots at the same time, or two slots the same day → both listed in the week, ordered by start; the hero picks the earliest. (Task 2 test `same-time runs both listed`.)
5. Midnight/timezone: server "today" in Lima vs a teacher abroad → no hydration mismatch because nothing in the schedule reads the browser clock on first render. (Task 2: functions take `today`/`nowMinutes` as arguments; Task 4 passes server values.)

---

### Task 1: Confirmed-student count per module run on `/teaching/class-groups`

**Files:**
- Modify: `packages/domain/src/teaching/TeachingReader.ts` (field on `TeachingClassGroup`)
- Modify: `apps/api/src/infra/persistence/teaching/DrizzleTeachingReader.ts` (compute it in `listClassGroupsOf` and `findClassGroup`)
- Modify: `apps/api/src/http/teaching/teachingSchemas.ts`, `apps/api/src/http/teaching/ListOwnClassGroupsRoute.ts` (description: "Running and finished — enrolling, closed, draft and retired ones are out")
- Modify: every `TeachingClassGroup` fixture (`grep -rln "courseMaterialUrls:" apps/api/src`) — add `students: 0` unless the test needs a value
- Modify: `apps/app/src/lib/docente/teaching.ts` (`TeachingClassGroup.students: number`)
- Test: `apps/api/src/infra/persistence/teaching/Teaching.integration.test.ts`, `apps/api/src/tests/teaching-routes.test.ts`

**Interfaces:**
- Produces: `TeachingClassGroup.students: number` — confirmed, non-deleted seats in **this module run** (same predicate as `DrizzleTeachingReader.countStudents`), in domain, HTTP (`students: z.number().int()`) and app types.

- [ ] **Step 1: Write the failing integration assertion** in the existing test `"lists exactly the teacher's own class groups still in the portal"`:

```ts
expect(groups.find((group) => group.id === A_RUNNING)?.students).toBe(1); // ZAPATA confirmed; RESERVED is reserved
expect(groups.find((group) => group.id === A_FINISHED)?.students).toBe(0);
```

and in `teaching-routes.test.ts` the serialized list item: `expect(body.items[0]).toMatchObject({ students: <fixture value> })` with the fixture's `students: 12`.

- [ ] **Step 2: Run to verify it fails** — `cd apps/api && npx vitest run src/tests/teaching-routes.test.ts` → FAIL (`students` missing). Integration: create a throwaway DB and run inside the Postgres container's net namespace exactly as in the memory note `local-postgres-podman-netns` (`podman exec only-one-coin_postgres_1 psql -U ooc -d postgres -c "create database ooc_t1"`, `nsenter … drizzle-kit migrate`, `npx vitest run -c vitest.integration.config.ts src/infra/persistence/teaching/Teaching.integration.test.ts`, drop the DB) → FAIL.
- [ ] **Step 3: Implement** — a correlated `count(*)` subquery per run in the reader's select (mind the Drizzle trap in `apps/api/CLAUDE.md` "Armadilha do Drizzle": alias + qualified names), map to `students`, serialize it, add to app type and fixtures.
- [ ] **Step 4: Run both suites** → PASS; also `npx vitest run` in `apps/api` (whole unit suite) → all pass; `cd apps/app && npx tsc --noEmit` → clean.
- [ ] **Step 5: Commit** — `feat(api): confirmed-student count per module run on the teacher's class groups`

### Task 2: Schedule module — now, next, this week

**Files:**
- Modify: `apps/app/src/lib/agenda.ts` (two fields on `AgendaClassGroup`, filled by `agendaClassGroup`; `agendaCatalogClassGroups` sets `students: null`, `materialUrl: null`)
- Create: `apps/app/src/lib/docente/schedule.ts`
- Test: `apps/app/src/lib/docente/schedule.test.ts`

**Interfaces:**
- Consumes: `AgendaClassGroup`, `AgendaEvent`, `eventsOn`, `weekDays`, `addDays` from `lib/agenda.ts`; `TeachingClassGroup.students` (Task 1).
- Produces:
  - `AgendaClassGroup.students: number | null` and `AgendaClassGroup.materialUrl: string | null` (the run's `moduleMaterialUrl`).
  - `type ClassMoment = { event: AgendaEvent; state: 'now' | 'next' }`
  - `nextClass(groups: AgendaClassGroup[], today: string, nowMinutes: number, horizonDays = 60): ClassMoment | null` — only `status === 'in_progress'` groups; `now` when `startMinutes <= nowMinutes < startMinutes + durationMinutes` today; otherwise the first event later today, then the following days up to the horizon; earliest start wins ties.
  - `weekClasses(groups: AgendaClassGroup[], today: string): { day: string; events: AgendaEvent[] }[]` — the 7 days of `weekDays(today)`, empty days included, in-progress groups only.
  - `type ClassWhen = { kind: 'now' } | { kind: 'in_minutes'; minutes: number } | { kind: 'today'; time: string } | { kind: 'tomorrow'; time: string } | { kind: 'day'; day: string; time: string }`
  - `classWhen(moment: ClassMoment, today: string, nowMinutes: number): ClassWhen` — `in_minutes` when today and < 180 min away; `today` beyond that; `tomorrow`; else `day`.

- [ ] **Step 1: Write the failing tests** (fixtures: one group `in_progress`, slots `mon 19:00–21:00` and `wed 19:00–21:00`, dates 2026-11-01→2026-12-21; a second group `sat 09:00–12:00`; `today = '2026-11-30'` (Monday)):

```ts
it('now inside a slot', () => expect(nextClass(g, '2026-11-30', 19 * 60 + 30)).toMatchObject({ state: 'now', event: { day: '2026-11-30', startTime: '19:00' } }))
it('end minute is not now', () => expect(nextClass(g, '2026-11-30', 21 * 60)).toMatchObject({ state: 'next', event: { day: '2026-12-02' } }))
it('next later today', () => expect(nextClass(g, '2026-11-30', 14 * 60)).toMatchObject({ state: 'next', event: { day: '2026-11-30', startTime: '19:00' } }))
it('same-time runs both listed', () => /* two groups mon 19:00 */ expect(weekClasses(two, '2026-11-30')[0].events).toHaveLength(2))
it('nextClass returns null without dated running groups', () => { expect(nextClass([finishedGroup], '2026-11-30', 600)).toBeNull(); expect(nextClass([], '2026-11-30', 600)).toBeNull() })
it('week has seven days, empty ones included', () => expect(weekClasses(g, '2026-11-30').map((d) => d.day)).toEqual(['2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05','2026-12-06']))
it('classWhen buckets', () => { /* 14:00 → 19:00 today = today '19:00'; 17:30 → in_minutes 90; tue → tomorrow; sat → day */ })
it('ignores a group after its last date', () => expect(nextClass(g, '2026-12-22', 0)).toBeNull())
```

- [ ] **Step 2: Run** — `cd apps/app && npx vitest run src/lib/docente/schedule.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement** `schedule.ts` on top of `eventsOn` (walk days from `today` to `today + horizonDays`); add the two `AgendaClassGroup` fields.
- [ ] **Step 4: Run** the test file and `npx tsc --noEmit` → PASS / clean.
- [ ] **Step 5: Commit** — `feat(app): derive the teacher's current, next and weekly classes`

### Task 3: Shared docente components — hero and class doors

**Files:**
- Create: `apps/app/src/components/docente/teacher-hero.tsx` (server-safe, no hooks)
- Create: `apps/app/src/components/docente/class-doors.tsx`
- Create: `apps/app/src/components/docente/class-when.tsx` (client: renders a `ClassWhen` with `useTranslations`)
- Test: `apps/app/src/components/docente/class-doors.test.ts` (pure helper only)
- Modify: the three `messages/backoffice/*.json` — new `bo.teacher_ui.*` keys

**Interfaces:**
- Consumes: `ClassWhen` (Task 2), `safeMeetUrl`, `safeClassroomLinks`, `parseClassLink`.
- Produces:
  - `TeacherHero({ label, title, subtitle, actions, children? }: { label: ReactNode; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children?: ReactNode })` — the dark block: yellow uppercase `label`, large `title`, muted `subtitle`, `actions` right-aligned (wrapping under on narrow columns via `@container`).
  - `classDoors(input: { meetUrl: string | null; classroomLinks: ClassroomLink[]; materialUrl: string | null; classPath: string }): { primary: { kind: 'meet' | 'open_class'; href: string }; classroom: string | null; material: string | null }` — pure, exported from `class-doors.tsx`.
  - `ClassDoors({ doors, tone }: { doors: ReturnType<typeof classDoors>; tone: 'dark' | 'light' })` — primary button + Classroom + Material (absent ones not rendered); external links `target="_blank" rel="noopener noreferrer"`.
  - `ClassWhenLabel({ when }: { when: ClassWhen })`.
  - i18n `bo.teacher_ui`: `now`, `next`, `in_minutes` (`"en {minutes, plural, one {# min} other {# min}}"`… pick wording per locale, hours when ≥ 60: `"en {hours} h"`), `today_at`, `tomorrow_at`, `day_at`, `enter_meet`, `open_class`, `classroom`, `material`, `students` (plural), `module` (`"Módulo {number}"`), `full_course`, `view_class`.

- [ ] **Step 1: Write the failing test** for `classDoors`:

```ts
it('meet leads when pasted', () => expect(classDoors({ meetUrl: 'https://meet.google.com/abc-defg-hij', classroomLinks: [], materialUrl: null, classPath: '/docente/class-groups/x' }).primary).toEqual({ kind: 'meet', href: 'https://meet.google.com/abc-defg-hij' }))
it('primary falls back to open class', () => {
  expect(classDoors({ meetUrl: null, classroomLinks: [], materialUrl: null, classPath: '/docente/class-groups/x' }).primary).toEqual({ kind: 'open_class', href: '/docente/class-groups/x' })
  expect(classDoors({ meetUrl: 'https://evil.example/meet', classroomLinks: [], materialUrl: null, classPath: '/p' }).primary.kind).toBe('open_class')
})
it('drops a non-Google material or classroom link', () => { const d = classDoors({ meetUrl: null, classroomLinks: [{ module: 1, url: 'https://x.com' }], materialUrl: 'https://x.com', classPath: '/p' }); expect(d.classroom).toBeNull(); expect(d.material).toBeNull() })
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the helper and the three components; Classroom picks the link of the run's module, else the first safe one. **Step 4: Run** test + `tsc` + `eslint src/components/docente` → PASS.
- [ ] **Step 5: Commit** — `feat(app): docente hero and class door components`

### Task 4: Inicio — the class-day screen

**Files:**
- Modify: `apps/app/src/app/[locale]/docente/(panel)/home/teacher-home.tsx` (rewrite the layout), `home/page.tsx` (pass `today`/`nowMinutes`)
- Create: `apps/app/src/app/[locale]/docente/(panel)/home/week-strip.tsx` (client: list of the week; clicking an event opens the calendar modal from Task 6 — until Task 6 lands, link to `/docente/class-groups/<id>`)
- Modify: `own-grade-registers.tsx`, `own-grade-records.tsx`, `own-classroom-access.tsx` — restyle only (cards), no data change
- Modify: messages (`bo.teacher_home.*`: `hero_label_now`, `hero_label_next`, `week_title`, `no_class_week`; remove `metric_class_groups`, `metric_students`, `class_groups_subtitle` if unused anywhere — `grep` first)

**Interfaces:**
- Consumes: `nextClass`, `weekClasses`, `classWhen` (Task 2); `TeacherHero`, `ClassDoors`, `classDoors`, `ClassWhenLabel` (Task 3); `getTeachingSummary` is no longer read here.
- Produces: nothing new for other tasks.

Order on screen (spec): greeting row with *Ver mis accesos de Classroom* → hero (label `now`/`next` + `ClassWhenLabel`, title `courseName · Módulo N`, subtitle `code · N alumnos`, `ClassDoors tone="dark"`) → week strip → `OwnGradeRegisters` → `OwnGradeRecords`. No running class: the existing `no_active_*` empty state in place of hero and week, registers and actas still below; the "finished waiting" sentence stays.

- [ ] **Step 1:** Implement; server computes `const now = isoToLimaDateTime(new Date().toISOString())` like `calendar/page.tsx`.
- [ ] **Step 2: Verify** — `npx tsc --noEmit`, `npx eslint 'src/app/[locale]/docente' src/components/docente`, `npx vitest run` → clean/pass. Visual check: see Task 10.
- [ ] **Step 3: Commit** — `feat(app): teacher home leads with the next class and the week`

### Task 5: Mis aulas — cards

**Files:**
- Modify: `apps/app/src/app/[locale]/docente/(panel)/class-groups/page.tsx` (also read `listOwnGradeRegisters()` and today/now)
- Replace: `class-groups/class-group-list.tsx` → card grid (keep the file name; it is the list)
- Modify: messages `bo.class_list.*` (`next_class`, `grades_progress` = `"{graded} / {total} notas"`, `finished_badge`, `no_open_register` = `"Notas oficiales"`)

**Interfaces:**
- Consumes: `TeachingClassGroup.students` (Task 1), `nextClass` per group (Task 2 — call with a one-group array), `classDoors`/`ClassDoors tone="light"` (Task 3), `OwnGradeRegisterRow` (`classGroupModuleId`, `graded`, `total`, `status`, `overdue`) from `lib/docente/teaching.ts`.

Card: course (title), `code · Módulo N` (or full course), slots, `N alumnos`, next class (`ClassWhenLabel`) for running ones, grades line + thin progress bar from the open register whose `classGroupModuleId === group.id` (`status` badge with the same tones as `GradeRegisterSummary`; `overdue` → "Fuera de plazo" in amber), doors row. Whole card links to `/docente/class-groups/<id>` (doors are separate links; avoid nested `<a>` — the card is an `<article>` with a stretched title link). In-progress first, then finished with a "Finalizada" badge; group by language when more than one, as today. (?) on the grades line (`help.teach_card_grades_what/how`).

- [ ] **Step 1:** Implement. **Step 2: Verify** tsc/eslint/vitest. **Step 3: Commit** — `feat(app): teacher class groups as cards with next class and grade progress`

### Task 6: Calendar modal — dark header (option A)

**Files:**
- Modify: `apps/app/src/components/agenda/class-agenda.tsx` (the `Dialog` block only)
- Modify: `apps/app/src/app/[locale]/docente/(panel)/home/week-strip.tsx` (open the same dialog — extract it as `ClassEventDialog` exported from `class-agenda.tsx`)
- Modify: messages (reuse `bo.teacher_ui.*`; drop nothing the backoffice still uses)

**Interfaces:**
- Consumes: `ClassWhen`/`classWhen` (Task 2), `TeacherHero`-like dark top, `classDoors`/`ClassDoors` (Task 3), `AgendaClassGroup.students/materialUrl`.
- Produces: `ClassEventDialog({ event, today, nowMinutes, classGroupBasePath, showTeacher, onClose }: { event: AgendaEvent | null; today: string; nowMinutes: number; classGroupBasePath: '/docente/class-groups' | '/backoffice/class-groups'; showTeacher: boolean; onClose: () => void })`.

Content (spec A): dark top — yellow `ClassWhenLabel`, course large, `Módulo N · HH:MM–HH:MM`; body — `ClassDoors tone="light"` with Meet leading, one muted line `code · N alumnos` (students omitted when `null`, i.e. backoffice), `showTeacher` adds the teacher's name line; footer link **Ver aula ›**. Period and status badge removed. Backoffice calendar keeps working (`showTeacher`).

- [ ] **Step 1:** Implement. **Step 2: Verify** tsc/eslint/vitest. **Step 3: Commit** — `feat(app): class dialog with the doors up front`

### Task 7: Class page — hero and tabs

**Files:**
- Modify: `apps/app/src/app/[locale]/docente/(panel)/class-groups/[classGroupId]/class-group-workspace.tsx` (layout only), `[classGroupId]/page.tsx` (pass today/now)
- Modify: `class-groups/class-resources.tsx` (keeps only "other modules' material", rendered in the tab), `class-group-facts.tsx` (fold into hero subtitle — delete if unused)
- Modify: messages `bo.class_tabs.*` (`grades` = `"Notas ({graded}/{total})"`, `course_material`, `notices`)

**Interfaces:**
- Consumes: Tasks 2–3; existing grade sheet state and handlers in the workspace (unchanged).

Hero: label `next`/`now` + when, title `courseName · Módulo N`, subtitle `code (copy button kept) · slots · start → end · N alumnos`, actions `ClassDoors tone="dark"` + *Herramientas* (when `tools.classTools` and running) + CSV download (finished, as today). Tabs (Radix/`role="tablist"` pattern used in `class-agenda.tsx`): **Notas** (register summary bar, batch, submit, the student list — same components and handlers, grades coloured: `>= passingGrade` emerald, below red, DA amber badge), **Material del curso** (only when other modules have material), **Avisos** (only `tools.notices`). Default tab Notas; tab in `?tab=` is not required.

- [ ] **Step 1:** Implement, moving JSX without changing handlers. **Step 2: Verify** — tsc/eslint and `npx vitest run src/lib/docente src/lib/grade-sheet*` (grade outbox/sheet tests must still pass). **Step 3: Commit** — `feat(app): class page with a class header and tabs`

### Task 8: Mi ficha and Mi cuenta — docente variant

**Files:**
- Modify: `apps/app/src/components/backoffice/teachers/teacher-file.tsx` (accept `variant?: 'backoffice' | 'docente'`, default `'backoffice'`; the docente variant renders `TeacherHero` with name, languages and the Classroom account e-mail, and the tabs Datos · Disponibilidad in card style)
- Modify: `apps/app/src/app/[locale]/docente/(panel)/profile/page.tsx` (`variant="docente"`; `classGroupBase` stays for the week grid links)
- Modify: `apps/app/src/components/backoffice/account/account-screen.tsx` (`variant?: 'backoffice' | 'docente'`; docente = hero with name/e-mail + one `Card` per section: language, password, second factor, sessions)
- Modify: `apps/app/src/app/[locale]/docente/(panel)/account/page.tsx`

**Interfaces:**
- Consumes: `TeacherHero` (Task 3).

Backoffice screens must render byte-for-byte the same markup as before (default variant). 

- [ ] **Step 1:** Implement. **Step 2: Verify** tsc/eslint/vitest; open `/backoffice/teachers/<id>` and `/backoffice/account` in Task 10 to confirm unchanged. **Step 3: Commit** — `feat(app): teacher's own file and account in the portal's style`

### Task 9: Herramientas — header

**Files:**
- Modify: `apps/app/src/app/[locale]/docente/(panel)/tools/page.tsx` (hero with the chosen class: `courseName · Módulo N`, `code`, prototype badge + (?) in the label row)
- Modify: `tools/class-tools.tsx` (the class `<select>` moves into the hero's actions slot, styled for dark; the four cards unchanged). Read the file first — it was edited outside this session.

- [ ] **Step 1:** Implement. **Step 2: Verify** tsc/eslint. **Step 3: Commit** — `feat(app): class tools under the class header`

### Task 10: Docs, full verification, visual pass

**Files:**
- Modify: `apps/app/README.md` (rows "Portal do docente — home / minhas turmas e turma / calendário / ferramentas / ficha": describe the new layouts), `docs/ROADMAP.md` (the existing 30/11 row: add "redesign das telas")
- Modify: `CLAUDE.md` root only if a rule changed (none expected in PR 1)

- [ ] **Step 1:** Update docs.
- [ ] **Step 2: Full verification** — `cd apps/app && npx tsc --noEmit && npx eslint src && npx vitest run`; `cd apps/api && npx vitest run`; the two integration files from Task 1. All green; paste the summary lines.
- [ ] **Step 3: Visual pass** — API on 3333 and app on 3000 from this worktree (start detached with `setsid -f nohup pnpm --filter @ooc/{api,app} dev`), sign in through the preview tab with `preview.teacher@example.com` / `preview1234` (`fetch('/api/auth/sign-in/email', …)` from the page), and screenshot at 1280×800 and `iphone-12-pro`: `/docente/home`, `/docente/class-groups`, `/docente/class-groups/01a16511-f3fa-79e3-9dc4-67529c28ce38`, the calendar dialog, `/docente/tools`, `/docente/profile`, `/docente/account`. Then as `preview.academic_supervisor@example.com` (`.claude/skills/preview/preview.sh academic_supervisor /backoffice/teacher-calendar`) confirm the backoffice calendar dialog, a teacher file and `/backoffice/account` look as before.
- [ ] **Step 4: Commit** — `docs: teacher portal screens after the redesign`
