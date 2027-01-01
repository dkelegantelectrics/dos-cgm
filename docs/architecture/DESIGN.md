# DESIGN — DOS:CGM: дизайн-система (Слой L1)

> **Статус:** канонический дом токенов, плотностей, типографики, тем и печатных макетов `DOS:CGM` (`[INV-09]`).
> **Две плотности:** `Office Dense` (`data-density="office"`) и `Field Rugged` (`data-density="field"`).
> **Единственный источник цвета:** CSS custom properties из каталога §4. Все `.tsx` читают цвет только через `var(--...)`.
> **Связанные дома:** инварианты и роли — `00_MASTER_CONTEXT.md`; `Node X-Ray`, 6 этапов, `cy_bs7671.ts` — `01_ENGINEERING_AND_QUOTING.md`; полевой офлайн-протокол и камера — `02_FIELD_EXECUTION_PWA.md`; 7 карманов и `Explain Calculation` — `03_MOTIVATION_AND_7POCKETS_LEDGER.md`; процесс и CI — `docs/WORKFLOW.md`.

---

## 1. Назначение и принципы

1. **Одна система, две плотности.** Офис работает с тысячами строк сметы и клавиатурой; монтажник — на солнце, в перчатках, одним большим пальцем. Плотность выбирается атрибутом `data-density` на `<html>` до первой отрисовки и не меняется внутри сессии экрана.
2. **Токены — контракт.** Размеры, цвета, радиусы и отступы существуют только как переменные. Компонент не знает о конкретном цвете.
3. **Деньги и нормы показываются только тем, кому их положено видеть.** Видимость задают проекции `DIRECTOR_VIEW`, `CLIENT_VIEW`, `ENGINEERING_VIEW`, `WORKER_VIEW` (`[INV-04]`); интерфейс не скрывает данные стилями — он не получает их от сервера.
4. **Цвет всегда дублируется текстом или иконкой.** Статус, этап, режим `НДС`, высота `Z` читаются без различения оттенков.
5. **Детерминизм отображения.** Число на экране есть результат `BigInt`-форматирования (§5.2); никакой `Number`, `toFixed`, `Intl.NumberFormat` над деньгами.

| Параметр | `Office Dense` | `Field Rugged` |
| :--- | :--- | :--- |
| Атрибут | `data-density="office"` | `data-density="field"` |
| Устройство | Chromebook / настольный браузер, мышь + клавиатура | Личные BYOD-смартфоны (`Android Chrome` и `iOS Safari` Web PWA) + опциональный планшет верстака `BENCH_DRAWING_VIEWER`, палец в перчатке |
| Высота строки таблицы | `38px` (`--row-height`) | карточки списка `>= 64px` |
| Минимальная цель касания | `32px` (мышь) | `>= 48px`, рекомендуемо `52px` (`--touch-target-min`) |
| Контраст текста | `>= 4.5:1` (`WCAG AA`) | `>= 7:1` в дневном свете (`WCAG AAA`) |
| Темы | `Light / Dark / System` | только светлая дневная схема |
| Зависимость от наведения | допустима как подсказка | `0` (`hover` не несёт функции) |
| Деньги (`*_cents`, `€`) | по роли (`DIRECTOR`, `ESTIMATOR` клиентские, `ACCOUNTANT`) | **`0` символов `€` и сумм на всех рабочих вкладках**; личный профиль `Мои начисления` (`My Pay`, только `BYOD_PERSONAL_PWA`) открывается за 1-тап шторкой `•••• €` (§7.6) |
| Базовый размер шрифта | `13px` | `18px` |

---

## 2. Ось плотности и ось темы

```
<html data-density="office|field"  data-theme="light|dark">
          |                              |
          |                              +-- Field: всегда light (атрибут принудительно сбрасывается)
          +-- задаётся маршрутом приложения: web (Cloudflare Pages) = office, BYOD Mobile Web PWA = field
```

- Плотность `office` назначает веб-оболочка; плотность `field` назначает полевое приложение. Один и тот же компонент библиотеки рендерится в обеих плотностях, различия приходят только из токенов.
- Селекторы переопределения плотности стоят **после** базовых и имеют ту же специфичность — порядок в каталоге §4 нормативен.

### 2.1. Тема `Light / Dark / System`

| Правило | Содержание |
| :--- | :--- |
| Выбор пользователя | `light`, `dark`, `system`; значение хранится в `localStorage` под ключом `dos.theme` |
| `system` | Разрешается через `matchMedia('(prefers-color-scheme: dark)')`; изменение системной темы применяется на лету, пока выбрано `system` |
| Zero-flash boot | Встроенный синхронный скрипт в `<head>` (до загрузки CSS-бандла) читает `dos.theme` и плотность, выставляет `data-theme` и `data-density` на `<html>`; первый кадр уже в итоговой теме |
| `Field Rugged` | Тёмная тема не применяется никогда: блок `[data-theme='dark']` ограничен офисной плотностью, а загрузочный скрипт для `data-density="field"` записывает `data-theme="light"` |
| Печать | Печать заперта на светлой теме: блок тёмной темы обёрнут в `@media not print`, а `@media print` дополнительно переопределяет поверхности и текст на светлые значения |
| Цвета данных | Токены `--wire-*`, `--conduit-*`, `--z-band-*`, `--stage-*` сохраняют смысл в обеих темах (меняется только фон подложки) |

```ts
// apps/web/src/theme/boot.ts — вставляется в index.html как inline <script> (без зависимостей)
(function bootTheme(): void {
  const root = document.documentElement;
  const density = root.dataset.density === 'field' ? 'field' : 'office';
  let pref: string | null = null;
  try { pref = window.localStorage.getItem('dos.theme'); } catch { pref = null; }
  const mode = pref === 'light' || pref === 'dark' ? pref : 'system';
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved = density === 'field' ? 'light' : mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;
  root.dataset.density = density;
  root.dataset.theme = resolved;
})();
```

Переключатель темы (`Light`, `Dark`, `System`) живёт в меню пользователя `Office Dense`; в `Field Rugged` его нет.

---

## 3. Статический запрет сырых цветов в `.tsx`

Raw `#hex`, `rgb()`, `rgba()`, `hsl()`, `hsla()` в файлах `.tsx` запрещены (`[INV-09]`). Допустимое место для литералов цвета — **только** `css`-блок каталога токенов §4 (файл `packages/ui/src/tokens/tokens.css`, зеркало блока ниже).

| Защита | Правило |
| :--- | :--- |
| Guard `check:no-raw-colors` | Скрипт перебирает все `*.tsx` в `apps/` и `packages/`; любое совпадение — ненулевой код выхода |
| Grep-правило 1 (литералы) | `grep -RInE '#[0-9A-Fa-f]{3,8}\b' --include='*.tsx' apps packages` даёт `0` строк |
| Grep-правило 2 (функции) | `grep -RInE '\b(rgb|rgba|hsl|hsla)\(' --include='*.tsx' apps packages` даёт `0` строк |
| Grep-правило 3 (произвольные значения) | `grep -RInE '\[#[0-9A-Fa-f]{3,8}\]|\[(rgb|hsl)a?\(' --include='*.tsx' apps packages` даёт `0` строк (классы с произвольным цветом) |
| Inline `style` | Цвет в `style={{ ... }}` задаётся только строкой вида `'var(--token)'` |
| Исключения | Нет. Для цвета, которого нет в каталоге, сначала добавляется токен в §4 вместе с парой `-bg/-fg` и проверкой контраста |
| Расположение | Guard запускается в `GitHub Actions` (Gate `lint-ui`, см. `docs/WORKFLOW.md`) и в `pre-commit` |

Токены данных (`--wire-*`, `--conduit-*`, `--z-band-*`) подставляются в `SVG`-слои и `Canvas` через `getComputedStyle(root).getPropertyValue('--wire-live-brown')`; литералы цвета в коде отрисовки не хранятся.

---

## 4. Каталог CSS-токенов

Нормативный порядок блоков: (1) `:root, [data-density="office"]` — базовая светлая палитра и метрики офиса; (2) `@media not print` + `[data-theme='dark']` — тёмная палитра, только офис; (3) `[data-density="field"]` — переопределения полевой плотности; (4) `@media print` — запертая светлая палитра.

```css
/* ==== (1) BASE: Light + Office Dense ==== */
:root,
[data-density="office"] {
  color-scheme: light;
  /* --- surfaces --- */
  --surface-canvas: #F3F4F6;        /* фон приложения */
  --surface-panel: #FFFFFF;         /* панели, карточки, ящики */
  --surface-raised: #FFFFFF;        /* поповеры, меню */
  --surface-sunken: #E8EAEE;        /* заголовки таблиц, бороздки */
  --surface-row-alt: #F8F9FB;       /* зебра строк */
  --surface-row-hover: #EAF0FA;
  --surface-row-selected: #D6E4FB;
  --surface-overlay: #14181F99;     /* затемнение под модальными окнами */
  --surface-plan-canvas: #E9EAEC;   /* приглушённая подложка PDF-плана */
  --plan-ink-dim: #8A909B;          /* линии PDF-плана: низкий контраст */
  /* --- text --- */
  --text-primary: #14181F;
  --text-secondary: #424A57;
  --text-muted: #5B6472;
  --text-disabled: #8C93A0;
  --text-inverse: #FFFFFF;
  --text-link: #0B4FB3;
  /* --- borders --- */
  --border-subtle: #DDE0E6;
  --border-default: #C3C8D1;
  --border-strong: #8F97A5;
  --grid-line: #E3E6EB;
  /* --- focus ring --- */
  --focus-ring-color: #1A5FD0;
  --focus-ring-width: 2px;
  --focus-ring-offset: 1px;
  --focus-ring: var(--focus-ring-width) solid var(--focus-ring-color);
  /* --- accent and feedback (+ -bg / -fg) --- */
  --accent: #0B4FB3;
  --accent-bg: #DCE8FA;
  --accent-fg: #083A85;
  --success: #1B7A3E;
  --success-bg: #DDF1E4;
  --success-fg: #0F5A2A;
  --warning: #A85F00;
  --warning-bg: #FDEBCB;
  --warning-fg: #6E3E00;
  --danger: #B42318;
  --danger-bg: #FBE0DD;
  --danger-fg: #8A1A11;
  --info: #0E6F8A;
  --info-bg: #D8EEF4;
  --info-fg: #0A5266;
  /* --- installation stage badges (STAGE_1_BOXES .. STAGE_6_TESTING_EAC) --- */
  --stage-1-bg: #E3DCCB;  --stage-1-fg: #4A3C16;   /* STAGE_1_BOXES */
  --stage-2-bg: #D5E4F5;  --stage-2-fg: #123F6E;   /* STAGE_2_CONTAINMENT */
  --stage-3-bg: #DCEBD3;  --stage-3-fg: #25511B;   /* STAGE_3_CABLING */
  --stage-4-bg: #EBDDF3;  --stage-4-fg: #4B2268;   /* STAGE_4_DB_ENCLOSURES */
  --stage-5-bg: #F8E2CC;  --stage-5-fg: #6B3600;   /* STAGE_5_SECOND_FIX */
  --stage-6-bg: #D3EDEA;  --stage-6-fg: #0D4A44;   /* STAGE_6_TESTING_EAC */
  /* --- operational status chips --- */
  --status-draft-bg: #E8EAEE;                 --status-draft-fg: #424A57;
  --status-frozen-bg: #D6E4FB;                --status-frozen-fg: #083A85;
  --status-pending-approval-bg: #FDEBCB;      --status-pending-approval-fg: #6E3E00;
  --status-blocked-by-trade-bg: #FBE0DD;      --status-blocked-by-trade-fg: #8A1A11;
  --status-need-inspection-bg: #E9E0F7;       --status-need-inspection-fg: #43237A;
  --status-rework-bg: #FAD9C4;                --status-rework-fg: #7A2E00;
  --status-signing-locked-bg: #D9DCE2;        --status-signing-locked-fg: #2E3541;
  --status-abandoned-in-place-bg: #EADCCB;    --status-abandoned-in-place-fg: #523516;
  /* --- Cyprus VAT badges --- */
  --vat-art-11b-reverse-charge-bg: #E9E0F7;   --vat-art-11b-reverse-charge-fg: #43237A;   /* 0 bps */
  --vat-standard-cy-19-bg: #DCE8FA;           --vat-standard-cy-19-fg: #083A85;           /* 1900 bps */
  --vat-reduced-cy-5-bg: #DDF1E4;             --vat-reduced-cy-5-fg: #0F5A2A;             /* 500 bps */
  /* --- BS 7671 wire colours (Node X-Ray, conductor graph) --- */
  --wire-live-brown: #7A4A22;
  --wire-neutral-blue: #1F63C4;
  --wire-earth-green: #2E9E4F;
  --wire-earth-yellow: #F2D200;
  --wire-earth-green-yellow: repeating-linear-gradient(45deg, var(--wire-earth-green) 0 6px, var(--wire-earth-yellow) 6px 12px);
  --wire-strapper-black: #1B1B1F;
  --wire-strapper-grey: #8A8F98;
  --wire-sleeve-brown: #A06A3A;
  --wire-dc-red: #C62828;
  --wire-dc-black: #0E0E10;
  /* --- conduit colours --- */
  --conduit-floor-red: #D32F2F;
  --conduit-ceiling-blue: #1976D2;
  /* --- Z-height bands (floor .. ceiling) --- */
  --z-band-1-floor: #D32F2F;       --z-band-1-floor-bg: #FBE0DD;
  --z-band-2-low: #EF6C00;         --z-band-2-low-bg: #FDE6CF;
  --z-band-3-hand: #2E7D32;         --z-band-3-hand-bg: #DDF1E4;
  --z-band-4-eye: #00838F;        --z-band-4-eye-bg: #D3EDEA;
  --z-band-5-ceiling: #1976D2;     --z-band-5-ceiling-bg: #D5E4F5;
  /* --- metrics --- */
  --row-height: 38px;
  --control-height: 30px;
  --touch-target-min: 32px;
  --inspector-width: 420px;
  --inspector-min-width: 320px;
  --inspector-max-width: 640px;
  --inspector-max-share: 55%;       /* верхний предел доли ширины окна */
  --inspector-rail-width: 36px;     /* свёрнутая рейка */
  --space-1: 2px;  --space-2: 4px;  --space-3: 8px;  --space-4: 12px;
  --space-5: 16px; --space-6: 24px; --space-7: 32px; --space-8: 48px;
  --radius-sm: 3px;  --radius-md: 6px;  --radius-lg: 10px;  --radius-pill: 999px;
  --shadow-drawer: 0 0 0 1px var(--border-default), 0 8px 24px #14181F33;
  /* --- fonts --- */
  --font-sans: system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif;
  --font-mono: ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace;
  --font-size-base: 13px;
  --font-size-small: 12px;
  --font-size-title: 16px;
  --line-height-base: 1.35;
}
/* ==== (2) DARK: только Office Dense, не печатается ==== */
@media not print {
  [data-theme='dark'][data-density="office"] {
    color-scheme: dark;
    --surface-canvas: #0F1217;
    --surface-panel: #171B22;
    --surface-raised: #1E232C;
    --surface-sunken: #11151B;
    --surface-row-alt: #1A1F27;
    --surface-row-hover: #222A36;
    --surface-row-selected: #1E3A66;
    --surface-overlay: #000000B3;
    --surface-plan-canvas: #20242B;
    --plan-ink-dim: #6F7785;
    --text-primary: #E6E9EF;
    --text-secondary: #B7BECB;
    --text-muted: #98A1B0;
    --text-disabled: #6B7381;
    --text-inverse: #0F1217;
    --text-link: #7DB2FF;
    --border-subtle: #262C37;
    --border-default: #343C4A;
    --border-strong: #566073;
    --grid-line: #232935;
    --focus-ring-color: #7DB2FF;
    --accent: #6AA6FF;     --accent-bg: #1B2F52;   --accent-fg: #BBD6FF;
    --success: #4CC27A;    --success-bg: #14301F;  --success-fg: #A6E3BD;
    --warning: #F0A33A;    --warning-bg: #3A2A0E;  --warning-fg: #F7D6A0;
    --danger: #F17369;     --danger-bg: #3E1814;   --danger-fg: #F8B8B2;
    --info: #52C2DD;       --info-bg: #11323C;     --info-fg: #A8E3F1;
    --stage-1-bg: #3A3322;  --stage-1-fg: #E8DDBC;  --stage-2-bg: #1B2F48;  --stage-2-fg: #BBD6F5;  --stage-3-bg: #1F3A1A;  --stage-3-fg: #C3E6B8;
    --stage-4-bg: #34244A;  --stage-4-fg: #DCC6F0;  --stage-5-bg: #47290F;  --stage-5-fg: #F5D1A8;  --stage-6-bg: #123B37;  --stage-6-fg: #B3E6E0;
    --status-draft-bg: #262C37;                 --status-draft-fg: #B7BECB;
    --status-frozen-bg: #1E3A66;                --status-frozen-fg: #BBD6FF;
    --status-pending-approval-bg: #3A2A0E;      --status-pending-approval-fg: #F7D6A0;
    --status-blocked-by-trade-bg: #3E1814;      --status-blocked-by-trade-fg: #F8B8B2;
    --status-need-inspection-bg: #2D2145;       --status-need-inspection-fg: #D6C6F2;
    --status-rework-bg: #46210B;                --status-rework-fg: #F6C9AA;
    --status-signing-locked-bg: #2E3541;        --status-signing-locked-fg: #D9DCE2;
    --status-abandoned-in-place-bg: #3B2B16;    --status-abandoned-in-place-fg: #E6CFAE;
    --vat-art-11b-reverse-charge-bg: #2D2145;   --vat-art-11b-reverse-charge-fg: #D6C6F2;
    --vat-standard-cy-19-bg: #1B2F52;           --vat-standard-cy-19-fg: #BBD6FF;
    --vat-reduced-cy-5-bg: #14301F;             --vat-reduced-cy-5-fg: #A6E3BD;
    --z-band-1-floor-bg: #3E1814;
    --z-band-2-low-bg: #47290F;
    --z-band-3-hand-bg: #14301F;
    --z-band-4-eye-bg: #123B37;
    --z-band-5-ceiling-bg: #1B2F48;
    --shadow-drawer: 0 0 0 1px var(--border-default), 0 8px 24px #000000A6;
  }
}
/* ==== (3) FIELD RUGGED: переопределения плотности ==== */
[data-density="field"] {
  color-scheme: light;
  --surface-canvas: #FFFFFF;
  --surface-panel: #FFFFFF;
  --surface-raised: #FFFFFF;
  --surface-sunken: #EDEFF2;
  --surface-row-alt: #F6F7F9;
  --surface-row-hover: #FFFFFF;      /* hover не несёт функции */
  --surface-row-selected: #CFE0FA;
  --text-primary: #000000;           /* 21:1 на белом */
  --text-secondary: #1A1F27;         /* >= 15:1 */
  --text-muted: #2E3541;             /* >= 11:1 */
  --text-disabled: #596273;          /* >= 6:1, только неактивные */
  --text-link: #063F94;
  --border-subtle: #8A92A0;
  --border-default: #4A5363;
  --border-strong: #1A1F27;
  --focus-ring-color: #063F94;
  --focus-ring-width: 4px;
  --focus-ring-offset: 2px;
  --accent: #063F94;     --accent-bg: #CFE0FA;  --accent-fg: #03265A;
  --success: #0C5C2B;    --success-bg: #CDEBD7; --success-fg: #053E1C;
  --warning: #7A4300;    --warning-bg: #FAD9A3; --warning-fg: #4A2900;
  --danger: #8F1A10;     --danger-bg: #F8CCC7;  --danger-fg: #5E0F08;
  --info: #07556C;       --info-bg: #C4E6EF;    --info-fg: #043746;
  --row-height: 64px;
  --control-height: 52px;
  --touch-target-min: 52px;          /* нижняя граница допускается 48px; по умолчанию 52px */
  --touch-gap-min: 8px;              /* зазор между соседними целями */
  --action-bar-height: 72px;         /* нижняя панель действий в зоне большого пальца */
  --status-strip-height: 44px;       /* Offline Queue и TUS Upload */
  --subtitle-strip-height: 40px;     /* Helper Subtitle */
  --space-3: 12px;  --space-4: 16px;  --space-5: 20px;  --space-6: 28px;
  --radius-md: 10px;  --radius-lg: 16px;
  --font-size-base: 18px;
  --font-size-small: 16px;
  --font-size-title: 24px;
  --line-height-base: 1.4;
}
/* ==== (4) PRINT: светлая палитра, A4 ==== */
@media print {
  :root,
  [data-theme='dark'],
  [data-density="office"],
  [data-density="field"] {
    color-scheme: light;
    --surface-canvas: #FFFFFF;
    --surface-panel: #FFFFFF;
    --surface-sunken: #F0F1F4;
    --surface-row-alt: #FFFFFF;
    --text-primary: #000000;
    --text-secondary: #1A1F27;
    --text-muted: #2E3541;
    --border-subtle: #8A92A0;
    --border-default: #4A5363;
    --font-size-base: 10.5pt;
    --row-height: auto;
  }
}
```

### 4.1. Правила чтения каталога
| Правило | Содержание |
| :--- | :--- |
| Пары `-bg/-fg` | Любой бейдж, чип, баннер берёт фон и текст только парой; пара обязана давать `>= 4.5:1` (`Office`) и `>= 7:1` (`Field`) |
| Имена этапов | `--stage-N-*` соответствует `STAGE_N_...` из `01_ENGINEERING_AND_QUOTING.md`; бейдж всегда содержит текст кода этапа или его номер |
| Статусы | Чип статуса рендерится из таблицы `status -> token` ниже; нового статуса без нового токена не существует |
| `НДС` | Бейдж режима показывает код (`ART_11B_REVERSE_CHARGE`, `STANDARD_CY_19`, `REDUCED_CY_5`) и ставку в `bps` через `formatBpsAsPercent` |
| Провода | `--wire-earth-green-yellow` — градиентное значение, применяется к `background`/`stroke`-паттерну; для линий `SVG` используется `<pattern>` на базе `--wire-earth-green` и `--wire-earth-yellow` |
| Z-диапазоны | Диапазон `Z` определяет цвет полосы на вертикальной шкале и на легенде плана; цвет всегда сопровождается подписью высоты в мм |

Чип статуса `X` берёт пару `--status-<kebab-case X>-bg/fg` (например, `BLOCKED_BY_TRADE` -> `--status-blocked-by-trade-bg/fg`).

---

## 5. Типографика

### 5.1. Контракт шрифтов
| Правило | Содержание |
| :--- | :--- |
| `--font-sans` | Системный стек; **zero webfont fetch**: ни `@font-face` с внешним `src`, ни `<link>` на шрифтовые сервисы. Первая отрисовка не ждёт сеть и работает офлайн |
| `--font-mono` | Обязателен для `sku_code`, `code_key`, `UUID`, `source_ref`, `payload_hash`, номеров накладных, ключей этапов |
| `.tabular-nums` | `font-variant-numeric: tabular-nums; text-align: right;` — обязателен для колонок `*_cents`, `qty`, `*_bps`, `norm_minutes_tenths` и любых сумм |
| Выравнивание | Числовые колонки выровнены вправо, заголовок числовой колонки тоже вправо; текстовые — влево |
| Нормы времени | `norm_minutes_tenths` (`BigInt`): `tenths / 10n` и `tenths % 10n` -> `"<целое>.<десятая>"`; `600 tenths` = `60.0 min` |
| Единицы | Единица измерения — отдельная ячейка или суффикс в `--text-muted` (`m`, `pcs`, `min`, `bps`) |

```css
.tabular-nums { font-variant-numeric: tabular-nums; text-align: right; font-family: var(--font-mono); }
```

### 5.2. `formatEurCents()` — точный алгоритм строки

Вход — только `bigint` (`*_cents`). Выход — строка `€1,234.50`. `Intl.NumberFormat`, `Number`, деление с плавающей точкой не используются.

1. Определить знак: `negative = cents < 0n`; взять `abs = negative ? -cents : cents`.
2. Преобразовать `abs` в десятичную строку цифр: `digits = abs.toString()`.
3. Дополнить слева нулями до длины `3`: `digits = digits.padStart(3, '0')`.
4. Разделить: `fraction = digits.slice(-2)`, `whole = digits.slice(0, -2)`.
5. Сгруппировать `whole` по три цифры справа налево разделителем `,` (посимвольный проход, без регулярных выражений над числами).
6. Собрать `(negative ? '-' : '') + '€' + groupedWhole + '.' + fraction`.

```ts
// packages/ui/src/format/formatEurCents.ts
export function formatEurCents(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const digits = abs.toString().padStart(3, '0');
  const fraction = digits.slice(-2);
  const whole = digits.slice(0, -2);
  let grouped = '';
  for (let i = 0; i < whole.length; i += 1) {
    const fromEnd = whole.length - i;
    grouped += whole[i];
    if (fromEnd > 1 && fromEnd % 3 === 1) grouped += ',';
  }
  return `${negative ? '-' : ''}€${grouped}.${fraction}`;
}
// formatEurCents(0n)        === '€0.00'
// formatEurCents(5n)        === '€0.05'
// formatEurCents(123450n)   === '€1,234.50'
// formatEurCents(-100000000n) === '-€1,000,000.00'
```

Колонка `*_cents` рендерит результат внутри `.tabular-nums`; у `ESTIMATOR` и других ролей без права `quote.price.%` колонка отсутствует в ответе сервера и в схеме колонок.

### 5.3. Проценты поверх целых `bps`

Пользователь вводит проценты, хранится целое `bps` (`10000 bps = 100 %`, `[INV-01]`). Поле процента — текстовое (`inputMode="decimal"`), не `type="number"`.

```ts
// packages/ui/src/format/percent.ts
const PERCENT_RE = /^(\d{1,3})(?:[.,](\d{1,2}))?$/;

/** '19' -> 1900n, '12,5' -> 1250n, '0.05' -> 5n; невалидный ввод -> null. Диапазон 0..10000 bps. */
export function parsePercentToBps(input: string): bigint | null {
  const m = PERCENT_RE.exec(input.trim());
  if (!m) return null;
  const whole = BigInt(m[1]);
  const frac = BigInt((m[2] ?? '').padEnd(2, '0') || '0');
  const bps = whole * 100n + frac;
  return bps <= 10000n ? bps : null;
}

/** 1900n -> '19 %', 1250n -> '12.5 %', 5n -> '0.05 %'. */
export function formatBpsAsPercent(bps: bigint): string {
  const whole = bps / 100n;
  const frac = (bps % 100n).toString().padStart(2, '0').replace(/0+$/, '');
  return `${whole.toString()}${frac ? '.' + frac : ''} %`;
}
```

Шкала ввода — две десятичные цифры (`1 bps = 0.01 %`); ввод более точный отвергается с сообщением в `--danger`.

---

## 6. `Office Dense`

### 6.1. Макет окна

```
+--------------------------------------------------------------------------------------------------+
| DOS:CGM | Project: Villa Aphrodite [DRAFT]  Floor: GF v | Theme v | Shift+P | Search (Ctrl+K)      |
+--------------------------------------------------------------------------------------------------+
| Domain tabs (6): Tab 1 | Tab 2 | Tab 3 | Tab 4 | Tab 5 | Tab 6   [Pass 1 claims: 142] [Solve Pass 2] |
+------------------+-------------------------------------------------------------+-----------------+
| Tree             | Grid (virtualized, 38px rows)                               | Inspector       |
|  Floors          | Room    | Item           | Qty | Stage | Z  | Price         | Drawer 420px    |
|   GF             |---------+----------------+-----+-------+----+---------------|  (320..640)     |
|    Kitchen       | Kitchen | Socket 2G      |   6 | [1]   | F  |      EUR ..   | [<] collapse    |
|    Living        | Kitchen | Spot 6W        |  14 | [5]   | C  |      EUR ..   | rail 36px       |
|   1F             | ...     | ...            | ... | ...   |    |               |                 |
+------------------+-------------------------------------------------------------+-----------------+
| Gangs: 128  Accessories: 46  | Rows: 1,284  Selected: 3   | Pass 2 solved 14:02 | rules v7        |
+--------------------------------------------------------------------------------------------------+
```

### 6.2. Грид сметы (`Virtualized Grid`)

| Правило | Содержание |
| :--- | :--- |
| Высота строки | Фиксированные `38px` (`--row-height`); строки не растут от содержимого, длинный текст усекается с `title`/детализацией в Inspector |
| Виртуализация | Рендерятся только видимые строки плюс запас `±10`; прокрутка при `5,000` строк — без потери кадров; высота полосы прокрутки считается как `rowCount * 38` |
| Клавиатура | Полная навигация без мыши: `Arrow` — ячейка, `Tab / Shift+Tab` — следующая/предыдущая редактируемая, `Enter` — редактировать/принять, `Esc` — отменить, `Space` — выбрать строку, `Shift+Arrow` — диапазон, `Ctrl+C / Ctrl+V` — копирование ячеек, `Ctrl+D` — заполнить вниз, `Delete` — очистить, `Ctrl+Z` — отмена, `Ctrl+K` — поиск, `Shift+P` — ящик 7 карманов, `Ctrl+B` — свернуть/развернуть Inspector |
| Фокус | Активная ячейка выделена `--focus-ring`; строка — `--surface-row-selected`; фокус-кольцо видно при любой теме |
| Изменение ширины колонок | Перетаскиванием границы заголовка и клавишами (`Alt+Left/Right`, шаг `8px`); минимум колонки `56px`; ширины сохраняются в `Saved Presets` пользователя |
| Гибкая главная колонка | Колонка `Item` (описание) занимает остаток ширины (`flex: 1 1 auto`, `min-width: 240px`); остальные колонки фиксированы, суммарная ширина не вызывает горизонтальной прокрутки на `1366px` |
| Закрепление | Заголовок и первая колонка закреплены (`position: sticky`) |
| Числа | `qty`, `*_cents`, `*_bps`, `norm_minutes_tenths` — `.tabular-nums`, вправо |
| Нулевая стоимость роли | У ролей без `quote.price.%` колонки цен отсутствуют, а не пусты |

### 6.3. Приглушённый холст PDF-плана

План показывается на подложке `--surface-plan-canvas`, линии `PDF` приглушаются до `--plan-ink-dim` (низкий контраст), чтобы цветные слои данных (`--wire-*`, `--conduit-*`, `--z-band-*`, метки узлов) читались поверх без конкуренции. Слои включаются независимо; подложка плана не получает `hover`-подсветки; масштаб `150 DPI` для обзора, `300 DPI` для вырезок.

### 6.4. `Inspector Drawer`

| Свойство | Значение |
| :--- | :--- |
| Положение | Правый край, `position: sticky`, на всю высоту рабочей области |
| Ширина | Изменяется перетаскиванием левой границы в диапазоне `320–640 px` (`--inspector-min-width`..`--inspector-max-width`), по умолчанию `420 px` (`--inspector-width`); верхний предел ограничен `--inspector-max-share` ширины окна |
| Сохранение ширины | В `Saved Presets` пользователя; значение вне диапазона приводится к границе |
| Рейка сворачивания | Кнопка `[<]` или `Ctrl+B` сворачивает панель в рейку `--inspector-rail-width` (`36px`) с вертикальной подписью и счётчиком выбранного; грид отдаёт освободившуюся ширину гибкой колонке |
| Содержимое | Свойства выбранной строки/узла, поля `qty`, `Z`, `source_ref` (`--font-mono`), вкладки `Details`, `Node X-Ray`, `Explain Calculation` (для `DIRECTOR`), `Audit` |
| `FROZEN` | При статусе `FROZEN` или утверждённой версии все поля `readonly`, мутирующих кнопок нет (§9) |

### 6.5. Ящик 7 карманов (`Shift+P`)

```
+--------------------------------------------------------------+
| 7-Pocket Budget          project: TV01_PRJ            [Esc]  |
+--------------------------------------------------------------+
| 0. Materials                           EUR      2,060.00     |
| 1. BWP                                 EUR      1,172.50     |
| 2. Motivation                          EUR        241.10     |
| 3. Buffer / AWP                        EUR         96.96     |
| 4. Taxes                               EUR        443.73     |
| 5. Engineering & Supervision           EUR         65.55     |
| 6. Company Expenses                    EUR        528.28     |
| 7. Margin                              EUR        796.88     |
+--------------------------------------------------------------+
| Explain Calculation > (select a pocket)                      |
+--------------------------------------------------------------+
```

| Правило | Содержание |
| :--- | :--- |
| Доступ | Горячая клавиша `Shift+P` существует **только** в сессии роли `DIRECTOR` (`DIRECTOR_VIEW`, `finance.pockets.%`); у остальных ролей обработчик не регистрируется, а данные карманов не загружаются |
| Состав | Строка `0. Materials` и семь операционных карманов; имена и формулы — `03_MOTIVATION_AND_7POCKETS_LEDGER.md` |
| Форма | Правый ящик поверх Inspector, закрывается `Esc`; не блокирует ввод в гриде |
| Суммы | `formatEurCents()` в `.tabular-nums`; остаток от деления центов показан тем же детерминированным правилом остатка, что и в расчёте |

### 6.6. Карточка `Explain Calculation`

Карточка раскрывает расчёт выбранной суммы цепочкой шагов: источник (`rules_version_id`, `source_ref`), входные величины, формула, целочисленный результат. Каждая строка шага — моноширинная, числа через `.tabular-nums`; остаток деления помечен значком `r` с распределением по правилу остатка. Карточка доступна только `DIRECTOR` (`[INV-04]`), содержит ссылку на `Audit` и не содержит ИИ-текста: объяснение собирается кодом из тех же шагов, что и расчёт.

```
+-- Explain Calculation ------------------------------------+
| Line: Socket 2G x 6      cost_class: FIELD_LABOR          |
| rules_version: 7         source_ref: TV01_PRJ/GF/K-04     |
| ------------------------------------------------------   |
| norm_minutes_tenths       36    (3.6 min x 6)             |
| standard_hour_rate_cents  2400  (EUR 24.00 / h)           |
| labor_cents  = 216 * 2400 / 600                  = 864    |
| remainder    = 216 * 2400 % 600                  = 0      |
| Result                                         EUR 8.64   |
+-----------------------------------------------------------+
```

### 6.7. Просмотр `cy_bs7671.ts` (reference viewer)

Только чтение. Показывает физические таблицы нормативного модуля (допустимые токи, поправочные коэффициенты группировки $C_g$, падение напряжения), версию модуля и ссылку на пункт `BS 7671`. Поиск по номеру пункта и `code_key`; значения — `--font-mono`, `.tabular-nums`. Любой экран, использующий значение из модуля, содержит ссылку «открыть в справочнике» на соответствующую строку. Редактирования нет.

### 6.8. `Saved Presets` UI

| Элемент | Правило |
| :--- | :--- |
| Что хранится | Раскладка колонок (порядок, ширины), фильтры грида, ширина Inspector, видимые слои плана, избранные позиции каталога (`saved_presets`, пространство `catalog.%`) |
| Панель | Выпадающий список в заголовке грида: `Apply`, `Save as...`, `Rename`, `Delete`, `Set default` |
| Область | `Personal` (владелец — сотрудник) и `Shared` (запись — `DIRECTOR`) |
| Применение | Мгновенно, без перезагрузки; активный пресет отмечен `--accent-bg`; изменённый после применения — суффикс `(modified)` |
| Ограничение | Пресет не содержит цен и не может раскрывать колонку, недоступную роли |

### 6.9. Панель `Node X-Ray`

Панель Inspector показывает жилы узла: список проводов (`BS 7671`: `--wire-live-brown`, `--wire-neutral-blue`, `--wire-earth-green-yellow`, `--wire-strapper-black`, `--wire-strapper-grey`, `--wire-sleeve-brown`, `--wire-dc-red`, `--wire-dc-black`), трубы (`--conduit-floor-red` для напольной, `--conduit-ceiling-blue` для потолочной) и полосы `Z` (`--z-band-1-floor`..`--z-band-5-ceiling`). Каждая жила — цветной штрих + текст (`L`, `N`, `PE`, `S1`, ...). Панель доступна в `Office Dense` и в `Field Rugged` (`WORKER_VIEW`, нулевые деньги); в поле штрих увеличен до `12px`.

### 6.10. Счётчик `Total Modular Gangs / Accessories`

Фиксированный блок строки состояния грида показывает два целых числа текущего фильтра и этажа: `Gangs` (сумма модульных постов, `qty` умножено на число модулей сборки) и `Accessories` (число аксессуаров). Оба — целые `bigint`-счётчики без денежного смысла; обновляются на каждое изменение выбора; пересчёт делает чистая функция над теми же `assembly_components`, что и смета.

### 6.11. Блок коммерческой корректировки `DIRECTOR`

Блок `Commercial Adjustment` в нижней части КП-экрана свёрнут по умолчанию (заголовок со стрелкой и подписью `DIRECTOR`). Разворачивается только у `DIRECTOR`; содержит скидку (`quote_adjustments`, `kind = DIRECTOR_DISCOUNT`), поле `reason` (обязательно), процентный ввод через `parsePercentToBps` и итог через `formatEurCents`. У остальных ролей блок не отрисовывается. В `CLIENT_VIEW` строка скидки появляется только при значении `!= 0`.

---

## 7. `Field Rugged`

### 7.1. Основа

| Правило | Содержание |
| :--- | :--- |
| Атрибут | `data-density="field"`; `data-theme` всегда `light` (§2.1), правила `data-theme` для тёмной схемы не действуют |
| Дневной контраст | Текст и интерактивные элементы `>= 7:1` относительно фона; индикаторы состояния — пары `-bg/-fg` из блока `Field` |
| Цели касания | `>= 48–52px` по обеим осям (`--touch-target-min: 52px`; допускается `48px` для вторичных элементов), зазор `>= --touch-gap-min` |
| Зона большого пальца | Главные действия — в нижней панели `--action-bar-height` (`72px`), прижатой к низу; верхняя часть — только чтение |
| Ноль зависимости от наведения | Ни одна функция, подсказка или раскрытие не зависит от `:hover`; всё, что видно при наведении, видно постоянно или по касанию |
| Ноль денег на рабочих вкладках | Все рабочие вкладки (`Задачи`, `Чертёж / Рентген узла`, `Протяжка`, `Чек-лист`, `Смена`, `Передача работы`) не содержат `€`, полей `*_cents` и сумм, поэтому передача разблокированного телефона коллеге для просмотра схемы `Wago` или трассы никогда не раскрывает заработок; при `mask_norms_in_field_app = TRUE` или на задачах `SHADOW_RUN` скрыты также плановые `norm_minutes`. Личные начисления изолированы в отдельной вкладке профиля `Мои начисления` (`My Pay`) за 1-тап шторкой `•••• €` (§7.6) |
| Жесты | Только касание; без долгого нажатия как единственного пути, без `drag` как единственного пути |
| Размер шрифта | `--font-size-base: 18px`, заголовки `24px` |

### 7.2. Единый экран `dod_checklist`

Чек-лист критериев приёмки (`dod_checklist`) помещается на одном экране без вложенной прокрутки страницы: крупные строки `>= 64px`, у каждой — переключатель `OK / Not OK` двумя кнопками `>= 52px`. Переход к фото и завершению — нижняя панель. Подробный порядок шагов — `02_FIELD_EXECUTION_PWA.md`.

```
+--------------------------------------------------+
| < Back     Task: Socket 2G x 6  [STAGE_5]        |  <- верх: чтение
| Kitchen / GF       Z: 300 mm  [floor band]       |
+--------------------------------------------------+
| Helper subtitle (RU)  Установить рамку и ...     |  40px strip
+--------------------------------------------------+
| 1. Box level and flush           [ OK ] [ NOT ]  |
| 2. Cable terminated, tails 150mm [ OK ] [ NOT ]  |
| 3. Earth continuity marked       [ OK ] [ NOT ]  |
| 4. Faceplate fixed, no gaps      [ OK ] [ NOT ]  |
| 5. Labels in place               [ OK ] [ NOT ]  |
+--------------------------------------------------+
| Queue: 3 pending   Upload: 62%  [=====>   ]      |  44px strip, всегда виден
+--------------------------------------------------+
| [ Camera ]            [ Finish task ]            |  72px action bar (низ)
+--------------------------------------------------+
```

### 7.3. Постоянная полоса `Offline Queue` и `TUS Upload`

| Правило | Содержание |
| :--- | :--- |
| Видимость | Полоса `--status-strip-height` закреплена над нижней панелью на **каждом** экране полевого приложения, без возможности скрыть |
| Содержимое | Число ожидающих мутаций `Offline Mutation Envelope`, состояние сети (`ONLINE` / `OFFLINE`), прогресс `TUS`-загрузки в процентах (целое), число неудачных повторов |
| Цвет | `OFFLINE` или есть ошибки — `--warning-bg/fg`; очередь пуста и сеть есть — `--success-bg/fg`; сбой `TUS` — `--danger-bg/fg`; цвет всегда с текстом |
| Касание | Тап открывает список очереди с кнопкой `Retry` (`>= 52px`) |

### 7.4. Полоса `Helper Subtitle`

Вторая строка перевода под заголовком задачи и критерием (`--subtitle-strip-height`). Режимы `Off | RU | Punjabi | Urdu | EL` выбираются на экране профиля; для `Urdu` включается `dir="rtl"` в пределах полосы. Перевод — справочный текст; задача и чек-лист остаются на английском (`BS 7671 English`). Перевод от ИИ имеет статус `PENDING_APPROVAL` до подтверждения человеком (`[INV-06]`).

### 7.5. Контекстный вызов нативной камеры смартфона (`2048–2560 px`, `0.5x` Ultra-Wide)

```
+--------------------------------------------------+
|  Task: DB-GF Main Board   [STAGE_4]              |
|  Item 3: Breaker ratings & wire ferrules         |
|                                                  |
|  [  📷 Снять фото (0.5x / 1x нативная камера) ]  |  >= 64px button
|  GPS: ON_SHIFT (PWA envelope)   2048-2560 px     |
|                                                  |
|  Preview: [ IMG 2560x1920 | 510 KB | FRESH_OK ]  |
+--------------------------------------------------+
|  [ Переснять (Retake) ]   [ Прикрепить (Use) ]   |  72px action bar
+--------------------------------------------------+
```

| Правило | Содержание |
| :--- | :--- |
| Источник и объективы | Контекстная кнопка фото вызывает **нативную камеру ОС смартфона** (`<input type="file" accept="image/*" capture="environment">`), давая доступ к сверхширокоугольному объективу `0.5x`, ночному режиму/HDR, автофокусу и фонарику и автоматически привязывая кадр к `(project_id, floor_id, room_id, node_id, checklist_item_id, employee_id)` |
| Разрешение и сжатие | Клиентский ресайз длинной стороны до `2048–2560 px` (`~3.5–5 MP`, `WebP / JPEG` качество `0.80–0.82`, `~350–750 KB`, сохранение родных пропорций `4:3` / `16:9`) для чёткого чтения номиналов автоматов `DB`, наконечников жил и экранов `Megger/Fluke`; `1280x720` (`720p`) служит строго нижним порогом отклонения `MIN_PHOTO_RESOLUTION_FLOOR` |
| Защита от выгрузки вкладки | Перед вызовом камеры PWA синхронно сохраняет `pending_photo_context` в `IndexedDB` (`02` разд. 17.1): при перезагрузке фоновой вкладки на `Android`/`iOS` карточка и черновик чек-листа восстанавливаются без потерь |
| Подвальный свежий кадр и GPS | Геолокация фиксируется через `navigator.geolocation` строго в `ON_SHIFT` (защита от очистки `EXIF GPS` браузером); подвальный кадр нативной камеры проверяется по доресайзному `EXIF DateTimeOriginal` в окне `fresh_gallery_window_minutes` (`CAPTURE_FRESH_VERIFIED` против блокирующего `LATE_GALLERY_UPLOAD` на точках невозврата); сразу после подтверждения `R2` (`r2_uploaded_at`) блоб удаляется из `IndexedDB` |

### 7.6. Вкладка профиля `Мои начисления` (`My Pay`) и 1-тап шторка приватности `•••• €`

```
+--------------------------------------------------+
| Профиль -> Мои начисления (My Pay)       [ 👁 ]  |  <- 1 тап: показать / скрыть суммы
| Период: 2027-01   Сессия: BYOD_PERSONAL_PWA      |
+--------------------------------------------------+
| Оплата за отработанные часы                      |
| (гарантированная база)                    •••• € |
|--------------------------------------------------|
| Бонус за объём — ждёт приёмки этапа              |
| (Stage Bonus — Waiting for Sign-off)      •••• € |
|--------------------------------------------------|
| Одобренный бонус к выплате                       |
| (Approved Bonus to Pay)                   •••• € |
|--------------------------------------------------|
| Стоимость переделки по акту #RW-04 (из бонуса)   |
| Остаток переделки к переносу (не более 50%) •••• €|
+--------------------------------------------------+
```

| Правило | Содержание |
| :--- | :--- |
| Изоляция по режиму сессии (`field_session_mode`) | Вкладка и API `Мои начисления` (`My Pay`) монтируются **только** в личной сессии `BYOD_PERSONAL_PWA` (`Google Workspace SSO` / magic link + опциональный `WebAuthn / Passkey`, ноль повторных PIN-запросов в поле). В режимах `BORROWED_DEVICE_SESSION` (чужой/резервный телефон) и `BENCH_DRAWING_VIEWER` (планшет чертежей на верстаке) вкладка и эндпоинты полностью исключены |
| Шторка `•••• €` по умолчанию (1 тап) | При открытии `Мои начисления` все суммы в евро закрыты чистой шторкой **`•••• €`** (`curtainState = 'CLOSED'`). Один тап по иконке глаза (`>= 52px`) переключает видимость сумм (`'OPEN'`); сотрудник по желанию может включить в настройках биометрию телефона (`WebAuthn` Face ID / отпечаток) без обязательного второго PIN |
| Автоматическое закрытие шторки | Переключение на любую рабочую вкладку (`Задачи`, `Чертёж / Рентген узла`, `Протяжка`, `Чек-лист`, `Смена`, `Передача работы`), сворачивание браузера (`visibilitychange -> hidden`, `pagehide`) или блокировка экрана мгновенно возвращает `curtainState = 'CLOSED'` (`•••• €`) |
| Вежливые и прямые формулировки | Используются строго канонические формулировки `00_MASTER_CONTEXT.md` §1.3 (`Guaranteed Hourly Pay`, `Stage Bonus — Waiting for Sign-off`, `Approved Bonus to Pay`, `Rework Cost — Deducted from Bonus`, `Rework Balance Carried to Future Bonuses — max 50%`); слова *«штраф»*, *«penalty»*, *«fine»* запрещены |

---

## 8. Печать: чистый `A4`

```css
@page { size: A4; margin: 14mm 12mm; }
@media print {
  .app-chrome, .inspector-drawer, .toolbar, .status-strip, .action-bar, .no-print { display: none !important; }
  body { background: var(--surface-canvas); color: var(--text-primary); font-family: var(--font-sans); }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr, .print-keep { break-inside: avoid; }
  .print-page-break { break-before: page; }
  a { color: var(--text-primary); text-decoration: none; }
}
```

| Макет | Содержание | Запрещено в печати |
| :--- | :--- | :--- |
| Клиентское КП (`CLIENT_VIEW`) | Шапка организации, объект, позиции с клиентскими ценами, `НДС` по режиму (`ART_11B_REVERSE_CHARGE` `0 bps`, `STANDARD_CY_19`, `REDUCED_CY_5`), график платежей `40/40/20`, итог; строка скидки — только при `!= 0` | Закупочные цены, маржа, карманы, `norm_minutes`, `source_ref`, `UUID`, `cost_class`, ставки, статусы чипов, комментарии `DIRECTOR` |
| Полевой лист | Задачи, комнаты, этап, `Z`, `dod_checklist` с пустыми полями для отметок, схема `Node X-Ray` | Любые `*_cents` и `€`; плановые `norm_minutes` при `mask_norms_in_field_app = TRUE`; данные других проектов |

| Правило печати | Содержание |
| :--- | :--- |
| Zero leak | Печатный макет строится из той же проекции, что и экран роли; скрытие `display: none` не заменяет отсутствие данных — в печатный `DOM` внутренние поля не попадают |
| Светлая тема | `@media print` запирает палитру; тёмная тема не печатается |
| Шрифты | `--font-sans` системный; `--font-mono` для кодов; размер `10.5pt` |
| Разрывы | Заголовок таблицы повторяется на каждой странице; строка не разрывается; подписи и итог не отрываются от последней строки |
| Нумерация | Колонтитул: номер страницы `i / n`, дата формирования, версия сметы (`quote_version`) |

---

## 9. Правило неизменяемости компонентов и слоты каталога

### 9.1. `Component Immutability Rule`

1. UI-компонент, отрисовывающий сущность в статусе `FROZEN` (утверждённая версия `quote_versions`, закрытый период, активная `rules_versions`, слепок `*_snapshots`), не получает мутирующих обработчиков: поля `readonly`, кнопки `Edit/Delete` не монтируются, а не отключаются.
2. Состав сборки (`point_assemblies` -> `assembly_components`) внутри сметы — снимок на момент добавления; изменение каталога не меняет уже созданную строку. Изменить состав можно только через новую версию сметы (`[INV-03]`).
3. Компонент не мутирует свои входные данные: вход — `readonly`-типы, изменение — через команду, создающую новое значение.
4. Правка утверждённого объекта выполняется кнопкой `New version`, создающей черновик `DRAFT`.

### 9.2. Правило слотов-селекторов каталога (`catalog slot pickers`)

| Правило | Содержание |
| :--- | :--- |
| Слот | Позиция сборки определяется слотом (категория, форм-фактор, модульность, допустимые бренды/серии) |
| Выбор | Селектор слота предлагает только позиции `catalog_items`, удовлетворяющие фильтру слота; ввод произвольного `sku_code` текстом не допускается |
| Поиск | Поиск по `sku_code` (`--font-mono`) и названию, клавиатурное управление: `Arrow` — выбор, `Enter` — подтвердить, `Esc` — закрыть |
| Совместимость | Несовместимая позиция показывается неактивной с причиной (`--text-disabled` + текст), а не скрывается |
| Результат | Выбор записывает ссылку `catalog_ref {sku_code|assembly_id}`; цена и норма подтягиваются из каталога на сервере |
| Зона касания | В `Field Rugged` селекторов каталога нет (ценообразование и состав — офис) |

---

## 10. Экраны `Office Dense`: каркасные макеты

### 10.1. Редактор плана (`Plan + Inspector`)

```
+------------------------------------------------------------------+-----------------+
| Layers: [x] PDF  [x] Nodes  [x] Conduit  [ ] Wires  [x] Z-bands    | Inspector       |
|                                                                  | Node: SK-014    |
|     +---------------- muted PDF canvas ----------------+          | Z: 300 mm [F]   |
|     |    o----(red floor conduit)----o                 |          | Tabs: Details   |
|     |    |                           |                 |          |  Node X-Ray     |
|     |    o----(blue ceiling conduit)-o                 |          |  Explain        |
|     +--------------------------------------------------+          |                 |
| Legend: [1 floor red] [2 low orange] [3 mid green] [4 high teal] [5 ceiling blue]   |
+------------------------------------------------------------------+-----------------+
```

---

## 11. Таблица принуждения

| Правило | Механизм | Где живёт |
| :--- | :--- | :--- |
| Нет сырых цветов в `.tsx` | Guard `check:no-raw-colors` + три grep-правила §3 | Gate `lint-ui`, `pre-commit` |
| Токены каталога полные | Тест `tokens.catalog.test.ts`: каждый обязательный токен §4 объявлен в `:root`; для каждого `-bg` есть `-fg` | `Vitest`, Gate `unit` |
| Контраст пар | Тест `tokens.contrast.test.ts`: пары `-bg/-fg` `>= 4.5:1` (`Office`), `>= 7:1` (`Field`) | `Vitest`, Gate `unit` |
| Dark не в `Field` и не в печати | Тест `theme.scope.test.ts`: блок `[data-theme='dark']` имеет `[data-density="office"]` и обёрнут в `@media not print` | `Vitest`, Gate `unit` |
| Zero-flash boot | Тест `boot.test.ts` (`jsdom`): `dataset.theme` выставлен до монтирования приложения; `field` -> `light` | `Vitest`, Gate `unit` |
| Нет webfont | Guard `check:no-webfont`: нет внешних `@font-face src` и `<link>` на шрифтовые хосты | Gate `lint-ui` |
| Форматирование денег | Property-тесты `formatEurCents` (`BigInt`, знак, нули, группировка), запрет `toFixed`/`parseFloat`/`Intl.NumberFormat` над деньгами статической проверкой | `Vitest`, Gate `unit` |
| Проценты и `bps` | Тесты `parsePercentToBps` / `formatBpsAsPercent` (границы `0`, `10000`, запятая, лишние знаки) | `Vitest`, Gate `unit` |
| Нулевые деньги на рабочих вкладках и шторка `•••• €` | Тест рабочих экранов `Field`: `0` полей `*_cents` и `0` символов `€`; в `BORROWED_DEVICE_SESSION` и `BENCH_DRAWING_VIEWER` вкладка `My Pay` отсутствует; в `BYOD_PERSONAL_PWA` `My Pay` монтируется со шторкой `•••• €` и авто-закрывается на `visibilitychange` и смене вкладки; запрет подстрок `штраф`/`penalty`/`fine` | `Vitest`, Gate `unit` |
| Цели касания | Тест компонентов `Field`: вычисленный размер интерактивных элементов `>= var(--touch-target-min)` | `Vitest` (`jsdom` + токены), Gate `unit` |
| Нет `:hover` в `Field` | Guard `check:no-field-hover`: стили `field`-слоя не содержат `:hover` | Gate `lint-ui` |
| Нативная камера `2048–2560 px` и 4 защиты | Тест конвейера камеры: запись `pending_photo_context` до `<input capture="environment">`, ресайз длинной стороны `2048–2560 px`, отклонение `< 1280x720` (`MIN_PHOTO_RESOLUTION_FLOOR`), блокировка `LATE_GALLERY_UPLOAD` на точках невозврата и очистка блоба из `IndexedDB` сразу после `r2_uploaded_at` | `Vitest`, Gate `unit` |
| Печатный zero leak | Тест `print.leak.test.ts`: `DOM` клиентского КП и полевого листа не содержит подстрок `source_ref`, `norm_minutes`, `cost_class`, маржи, `UUID` | `Vitest`, Gate `unit` |
| `Shift+P` только `DIRECTOR` | Тест: для остальных ролей обработчик не зарегистрирован, запрос карманов не отправляется | `Vitest`, Gate `unit` |
| Неизменяемость `FROZEN` | Тест компонентов: при `FROZEN` нет мутирующих элементов; на стороне БД — `trg_*_immutable` | `Vitest` + `pglite`, Gate `sql` |
| Словарь без истории | `scripts/verify-zero-legacy.sh` -> `Zero-Legacy Grep = 0 matches` | Gate `zero-legacy` |
| Изоляция вкладок | Архитектурный линтер: нулевой импорт между вкладками доменов (`[INV-07]`) | Gate `arch-lint` |
