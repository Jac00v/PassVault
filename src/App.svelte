<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import { flip } from 'svelte/animate';
  import { cubicOut } from 'svelte/easing';
  import { invoke } from '@tauri-apps/api/core';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { openUrl } from '@tauri-apps/plugin-opener';
  import {
    BASE_THEME_COLORS,
    CUSTOM_THEME_COLOR_FIELDS,
    THEME_PRESETS,
    applyTheme,
    createCustomThemeId,
    detectSystemThemeBase,
    previewForColors,
    readCustomThemes,
    readThemePreference,
    resolveTheme,
    saveCustomThemes,
    saveThemePreference,
    type CustomTheme,
    type CustomThemeBase,
    type ResolvedTheme,
    type ThemePreference,
    type ThemeSwatch,
  } from './themes';
  import {
    monogramHue,
    normalizeLogoDomain,
    readLogoSettings,
    resizeLogoFile,
    saveLogoSettings,
    type LogoProvider,
  } from './logos';

  type Entry = {
    id: string;
    title: string;
    username: string;
    email: string;
    password: string;
    url: string;
    notes: string;
    totpSecret: string;
    cardNumber: string;
    cardHolder: string;
    cardExpiry: string;
    cardCvv: string;
    cardPin: string;
    favorite: boolean;
    kind: string;
    logo: string;
    logoMode: string;
    sourceVault: string;
    sourceCreatedAt: string;
    sourceModifiedAt: string;
  };

  type Preview = { entries: Entry[]; duplicateIds: string[]; duplicateMatches: { incomingId: string; existingId: string }[]; warnings: string[]; skipped: number };
  type ImportResult = { added: number; updated: number; skipped: number };
  type TotpCode = { code: string; remaining: number; step: number };
  type View = 'all' | 'favorites' | 'authenticator' | 'settings';
  type Filter = Exclude<View, 'settings'>;
  type SortOrder = 'alphabetical' | 'latest-used';
  type PaletteCommand = { id: string; label: string; hint: string; icon: string; run: () => void | Promise<void> };
  type DialogKind = 'error' | 'success' | 'info' | 'confirm';
  type AppDialog = {
    kind: DialogKind;
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel?: string;
    onConfirm?: () => void | Promise<void>;
  };

  const motion = { fast: 150, base: 240, slow: 320 };
  const easeOut = cubicOut;
  const easeSpring = (t: number): number => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };
  const autoLockMs = 15 * 60 * 1000;
  const autoLockWarningMs = 60 * 1000;
  const usageStorageKey = 'passvault-entry-usage';
  const filterStorageKey = 'passvault-filter';
  const sortStorageKey = 'passvault-sort-order';
  const kindLabels: Record<string, string> = {
    login: 'Login',
    note: 'Secure note',
    alias: 'Email alias',
    creditCard: 'Credit card',
    identity: 'Identity',
    custom: 'Custom item',
  };
  const titleCollator = new Intl.Collator(undefined, { sensitivity: 'base' });

  function readEntryUsage(): Record<string, number> {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(usageStorageKey) ?? '{}');
      if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
      return Object.fromEntries(Object.entries(stored).filter(([, time]) => typeof time === 'number' && Number.isFinite(time)));
    } catch {
      return {};
    }
  }

  function readFilter(): Filter {
    try {
      const stored = localStorage.getItem(filterStorageKey);
      return stored === 'favorites' || stored === 'authenticator' ? stored : 'all';
    } catch {
      return 'all';
    }
  }

  function readSortOrder(): SortOrder {
    try { return localStorage.getItem(sortStorageKey) === 'latest-used' ? 'latest-used' : 'alphabetical'; }
    catch { return 'alphabetical'; }
  }

  let mode: 'loading' | 'create' | 'unlock' | 'ready' = 'loading';
  let themePreference: ThemePreference = readThemePreference();
  let customThemes: CustomTheme[] = readCustomThemes();
  let systemThemeBase: CustomThemeBase = detectSystemThemeBase();
  const initialLogoSettings = readLogoSettings();
  let fetchLogosEnabled = initialLogoSettings.enabled;
  let logoProvider: LogoProvider = initialLogoSettings.provider;
  let logoFetching = false;
  let logoBatchBusy = false;
  let logoBatchProgress = '';
  let reducedMotion = false;
  let listLoading = false;
  let keepUnlocked = false;
  let sortOrder: SortOrder = readSortOrder();
  let entryUsage = readEntryUsage();
  let masterPassword = '';
  let confirmPassword = '';
  let error = '';
  let entries: Entry[] = [];
  let selectedId = '';
  let search = '';
  let view: View = readFilter();
  let showPassword = false;
  let showCardNumber = false;
  let showCardSecrets = false;
  let copied = '';
  let clipboardValue = '';
  let totpCode = '';
  let totpError = '';
  let remaining = 30;
  let totpStep = 30;
  let lastTotpCounter = -1;
  let createMenuOpen = false;
  let editorOpen = false;
  let editing: Entry = blankEntry();
  let editPasswordVisible = false;
  let qrScanning = false;
  let totpInput: HTMLInputElement | undefined;
  let showMoreEntryFields = false;
  let loginIdentifier = '';
  let importPreview: Preview | null = null;
  let importBusy = false;
  let restoreOpen = false;
  let restorePassword = '';
  let restoreBusy = false;
  let restoreError = '';
  let locking = false;
  let toast = '';
  let toastCentered = false;
  let toastCheck = false;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let clipboardTimer: ReturnType<typeof setTimeout> | undefined;
  let clipboardDeadline = 0;
  let clipboardRemaining = 0;
  let copyNotice = false;
  let passwordRevealTimer: ReturnType<typeof setTimeout> | undefined;
  let autoLockRemaining = autoLockMs;
  let autoLockPaused = false;
  let autoLockSeconds = 0;
  let lockWarning = false;
  let nativeDialogOpen = false;
  let lastActivity = Date.now();
  let selected: Entry | undefined;
  let filteredEntries: Entry[] = [];
  let emailSuggestions: string[] = [];
  let searchInput: HTMLInputElement | undefined;
  let detailView: HTMLElement | undefined;
  let detailScrollPositions = new Map<string, number>();
  let commandOpen = false;
  let commandQuery = '';
  let commandIndex = 0;
  let commandInput: HTMLInputElement | undefined;
  let commandList: HTMLElement | undefined;
  let commandResults: PaletteCommand[] = [];
  let appDialog: AppDialog | null = null;
  let themeEditorOpen = false;
  let themeDraft: CustomTheme = emptyThemeDraft();
  let themeEditorError = '';
  let themeDraftExists = false;
  let resolvedTheme: ResolvedTheme = resolveTheme(themePreference, systemThemeBase, customThemes);

  $: resolvedTheme = resolveTheme(themePreference, systemThemeBase, customThemes);
  $: if (typeof document !== 'undefined') applyTheme(resolvedTheme);
  $: themeDraftExists = !!themeDraft.id && customThemes.some((theme) => theme.id === themeDraft.id);
  $: selected = entries.find((entry) => entry.id === selectedId);
  $: autoLockPaused = createMenuOpen || editorOpen || importPreview !== null || restoreOpen || commandOpen || nativeDialogOpen || importBusy || logoBatchBusy || appDialog !== null || themeEditorOpen;
  $: autoLockSeconds = Math.ceil(autoLockRemaining / 1000);
  $: lockWarning = !keepUnlocked && !autoLockPaused && mode === 'ready' && autoLockRemaining > 0 && autoLockRemaining <= autoLockWarningMs;
  $: if (commandOpen) commandResults = buildPaletteCommands(commandQuery);
  $: emailSuggestions = [...new Map(entries
    .flatMap((entry) => [entry.email, entry.username])
    .map((email) => email.trim())
    .filter((email) => email.includes('@'))
    .map((email) => [email.toLowerCase(), email])).values()];
  $: {
    if (view === 'settings') {
      filteredEntries = [];
    } else {
      const query = search.trim().toLowerCase();
      filteredEntries = entries
        .filter((entry) => view === 'favorites' ? entry.favorite : view === 'authenticator' ? !!entry.totpSecret : true)
        .filter((entry) => `${entry.title} ${entry.username} ${entry.email} ${entry.url} ${entry.cardHolder} ${entry.cardNumber} ${entry.cardExpiry} ${entry.sourceVault}`.toLowerCase().includes(query))
        .sort((a, b) => Number(b.favorite) - Number(a.favorite) || (sortOrder === 'latest-used' ? (entryUsage[b.id] ?? 0) - (entryUsage[a.id] ?? 0) : 0) || titleCollator.compare(a.title, b.title));
    }
  }

  function blankEntry(): Entry {
    return { id: '', title: '', username: '', email: '', password: '', url: '', notes: '', totpSecret: '', cardNumber: '', cardHolder: '', cardExpiry: '', cardCvv: '', cardPin: '', favorite: false, kind: 'login', logo: '', logoMode: '', sourceVault: '', sourceCreatedAt: '', sourceModifiedAt: '' };
  }

  onMount(() => {
    void checkVault();
    let unlistenClose: (() => void) | undefined;
    void getCurrentWindow().onCloseRequested(async () => {
      await clearSecretClipboard();
    }).then((unlisten) => unlistenClose = unlisten);
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => { reducedMotion = motionQuery.matches; };
    updateMotion();
    motionQuery.addEventListener('change', updateMotion);
    const schemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const updateSystemTheme = () => { systemThemeBase = schemeQuery.matches ? 'dark' : 'light'; };
    updateSystemTheme();
    schemeQuery.addEventListener('change', updateSystemTheme);
    let unlistenTheme: (() => void) | undefined;
    void getCurrentWindow().theme().then((value) => {
      if (value === 'dark' || value === 'light') systemThemeBase = value;
    }).catch(() => { /* The desktop may not expose an app theme. */ });
    void getCurrentWindow().onThemeChanged((event) => {
      if (event.payload === 'dark' || event.payload === 'light') systemThemeBase = event.payload;
    }).then((unlisten) => unlistenTheme = unlisten).catch(() => { /* Theme events are optional. */ });
    const tick = window.setInterval(() => {
      const now = Date.now();
      if (clipboardDeadline) {
        clipboardRemaining = Math.max(0, Math.ceil((clipboardDeadline - now) / 1000));
        if (clipboardRemaining === 0) void clearSecretClipboard();
      }
      if (mode !== 'ready') return;
      if (selected?.totpSecret) {
        const seconds = Math.floor(now / 1000);
        remaining = totpStep - (seconds % totpStep);
        const counter = Math.floor(seconds / totpStep);
        if (counter !== lastTotpCounter) {
          void refreshTotp(selected.totpSecret, selected.id);
        }
      }
      if (!keepUnlocked) {
        if (autoLockPaused) {
          lastActivity = now - (autoLockMs - autoLockRemaining);
        } else {
          autoLockRemaining = Math.max(0, autoLockMs - (now - lastActivity));
          if (autoLockRemaining === 0) void lockNow();
        }
      }
    }, 1000);
    const activity = () => {
      lastActivity = Date.now();
      if (mode === 'ready' && !keepUnlocked) autoLockRemaining = autoLockMs;
    };
    const releaseNativeDialog = () => { nativeDialogOpen = false; };
    const shortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        if (commandOpen) {
          event.preventDefault();
          closeCommandPalette();
        } else if (mode === 'ready' && !createMenuOpen && !editorOpen && !importPreview && !restoreOpen && !appDialog && !themeEditorOpen) {
          event.preventDefault();
          openCommandPalette();
        }
        return;
      }
      if (event.key === '/' && mode === 'ready' && !typing && !createMenuOpen && !editorOpen && !importPreview && !restoreOpen && !commandOpen && !appDialog && !themeEditorOpen) {
        event.preventDefault();
        searchInput?.focus();
      }
    };
    window.addEventListener('pointerdown', activity);
    window.addEventListener('keydown', activity);
    window.addEventListener('keydown', shortcut);
    window.addEventListener('focus', releaseNativeDialog);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener('pointerdown', activity);
      window.removeEventListener('keydown', activity);
      window.removeEventListener('keydown', shortcut);
      window.removeEventListener('focus', releaseNativeDialog);
      motionQuery.removeEventListener('change', updateMotion);
      schemeQuery.removeEventListener('change', updateSystemTheme);
      unlistenTheme?.();
      unlistenClose?.();
      if (clipboardTimer) clearTimeout(clipboardTimer);
      if (toastTimer) clearTimeout(toastTimer);
      if (passwordRevealTimer) clearTimeout(passwordRevealTimer);
    };
  });

  async function checkVault() {
    try {
      if (!await invoke<boolean>('vault_status')) {
        mode = 'create';
        return;
      }
      if (await invoke<boolean>('try_auto_unlock_vault')) {
        keepUnlocked = true;
        mode = 'ready';
        lastActivity = Date.now();
        autoLockRemaining = autoLockMs;
        await loadEntries();
        return;
      }
      mode = 'unlock';
    } catch (cause) {
      error = errorMessage(cause);
      mode = 'unlock';
    }
  }

  async function submitVault(event: SubmitEvent) {
    event.preventDefault();
    error = '';
    if (mode === 'create') {
      if (masterPassword.length < 12) {
        error = 'Use at least 12 characters for your master password.';
        return;
      }
      if (masterPassword !== confirmPassword) {
        error = 'Those master passwords do not match.';
        return;
      }
    }
    try {
      await invoke(mode === 'create' ? 'create_vault' : 'unlock_vault', { masterPassword });
      masterPassword = '';
      confirmPassword = '';
      mode = 'ready';
      error = '';
      lastActivity = Date.now();
      autoLockRemaining = autoLockMs;
      await loadEntries();
    } catch (cause) {
      error = errorMessage(cause);
    }
  }

  async function loadEntries() {
    const previousId = selectedId;
    listLoading = true;
    try {
      entries = await invoke<Entry[]>('get_entries');
      const next = entries.find((entry) => entry.id === previousId) ?? entries[0];
      if (next) {
        await selectEntry(next);
      } else {
        selectedId = '';
        hideRevealedPassword();
        totpCode = '';
        totpError = '';
      }
    } finally {
      listLoading = false;
    }
  }

  async function selectEntry(entry: Entry) {
    rememberDetailScroll();
    selectedId = entry.id;
    hideRevealedPassword();
    totpError = '';
    totpCode = '';
    if (entry.totpSecret) await refreshTotp(entry.totpSecret, entry.id);
    void restoreDetailScroll(entry.id);
  }

  function backToList() {
    rememberDetailScroll();
    selectedId = '';
    totpCode = '';
    hideRevealedPassword();
    void restoreDetailScroll('welcome');
  }

  function setSystemTheme() {
    themePreference = { mode: 'system' };
    saveThemePreference(themePreference);
  }

  function setPresetTheme(id: string) {
    themePreference = { mode: 'preset', id };
    saveThemePreference(themePreference);
  }

  function setCustomTheme(id: string) {
    themePreference = { mode: 'custom', id };
    saveThemePreference(themePreference);
  }

  function isPresetChosen(id: string): boolean {
    return themePreference.mode === 'preset' && themePreference.id === id;
  }

  function isCustomChosen(id: string): boolean {
    return themePreference.mode === 'custom' && themePreference.id === id;
  }

  function themePreviewStyle(preview: ThemeSwatch): string {
    return `background: linear-gradient(135deg, ${preview.background}, ${preview.surface});`;
  }

  function systemThemePreview(): ThemeSwatch {
    return previewForColors(BASE_THEME_COLORS[systemThemeBase]);
  }

  function emptyThemeDraft(): CustomTheme {
    return { id: '', name: '', base: 'light', colors: { ...BASE_THEME_COLORS.light } };
  }

  function openNewTheme() {
    const base: CustomThemeBase = resolvedTheme.base === 'dark' || resolvedTheme.base === 'oled' ? 'dark' : 'light';
    themeEditorError = '';
    themeDraft = {
      id: createCustomThemeId(),
      name: '',
      base,
      colors: { ...BASE_THEME_COLORS[base] },
    };
    themeEditorOpen = true;
  }

  function openEditTheme(theme: CustomTheme) {
    themeEditorError = '';
    themeDraft = { ...theme, colors: { ...theme.colors } };
    themeEditorOpen = true;
  }

  function closeThemeEditor() {
    themeEditorOpen = false;
    themeDraft = emptyThemeDraft();
    themeEditorError = '';
  }

  function resetThemeDraftColors() {
    themeDraft = { ...themeDraft, colors: { ...BASE_THEME_COLORS[themeDraft.base] } };
  }

  function saveThemeDraft() {
    const name = themeDraft.name.trim();
    if (!name) {
      themeEditorError = 'Give this theme a name before saving.';
      return;
    }
    const invalid = CUSTOM_THEME_COLOR_FIELDS.find((field) => !/^#[0-9a-f]{6}$/i.test(themeDraft.colors[field.key]));
    if (invalid) {
      themeEditorError = `Choose a valid color for ${invalid.label.toLowerCase()}.`;
      return;
    }
    const saved: CustomTheme = { ...themeDraft, name: name.slice(0, 40) };
    const exists = customThemes.some((theme) => theme.id === saved.id);
    customThemes = exists
      ? customThemes.map((theme) => theme.id === saved.id ? saved : theme)
      : [...customThemes, saved];
    saveCustomThemes(customThemes);
    themePreference = { mode: 'custom', id: saved.id };
    saveThemePreference(themePreference);
    closeThemeEditor();
    showToast('Theme saved', false, true);
  }

  function duplicateThemeDraft() {
    themeDraft = {
      ...themeDraft,
      id: createCustomThemeId(),
      name: `${themeDraft.name.trim() || 'Custom theme'} copy`,
      colors: { ...themeDraft.colors },
    };
    themeEditorError = '';
  }

  function deleteThemeDraft() {
    const id = themeDraft.id;
    if (!id) return;
    customThemes = customThemes.filter((theme) => theme.id !== id);
    saveCustomThemes(customThemes);
    if (themePreference.mode === 'custom' && themePreference.id === id) {
      themePreference = { mode: 'preset', id: themeDraft.base === 'dark' ? 'dark' : 'light' };
      saveThemePreference(themePreference);
    }
    closeThemeEditor();
    showToast('Theme deleted');
  }

  function setFetchLogosEnabled(enabled: boolean) {
    fetchLogosEnabled = enabled;
    saveLogoSettings({ enabled: fetchLogosEnabled, provider: logoProvider });
  }

  function setLogoProvider(provider: LogoProvider) {
    logoProvider = provider;
    saveLogoSettings({ enabled: fetchLogosEnabled, provider: logoProvider });
  }

  async function handleLogoUpload(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    nativeDialogOpen = false;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    error = '';
    try {
      editing.logo = await resizeLogoFile(file);
      editing.logoMode = 'custom';
    } catch (cause) {
      error = errorMessage(cause);
    }
  }

  function removeLogo() {
    editing.logo = '';
    editing.logoMode = '';
  }

  async function fetchLogoForEditing() {
    const domain = normalizeLogoDomain(editing.url);
    if (!domain) {
      error = 'Enter a valid website address before fetching a logo.';
      return;
    }
    if (logoFetching) return;
    error = '';
    logoFetching = true;
    try {
      const logo = await invoke<string | null>('fetch_site_logo', { domain, provider: logoProvider });
      if (logo) {
        editing.logo = logo;
        editing.logoMode = 'auto';
      } else {
        error = 'No logo was found for this website. You can upload one instead.';
      }
    } catch (cause) {
      error = errorMessage(cause);
    } finally {
      logoFetching = false;
    }
  }

  async function fetchAndAttachLogo(entry: Entry) {
    const domain = normalizeLogoDomain(entry.url);
    if (!domain) return;
    try {
      const logo = await invoke<string | null>('fetch_site_logo', { domain, provider: logoProvider });
      if (!logo) return;
      const current = entries.find((saved) => saved.id === entry.id);
      if (!current || current.logo) return;
      const updated = await invoke<Entry>('save_entry', { entry: { ...current, logo, logoMode: 'auto' } });
      entries = entries.map((saved) => saved.id === updated.id ? updated : saved);
    } catch {
      /* Website logos are optional. */
    }
  }

  async function fetchMissingLogos() {
    if (logoBatchBusy) return;
    logoBatchBusy = true;
    logoBatchProgress = '';
    let updatedCount = 0;
    try {
      const pending = entries.filter((entry) => !entry.logo && normalizeLogoDomain(entry.url));
      for (let index = 0; index < pending.length; index += 1) {
        const entry = pending[index];
        logoBatchProgress = `Fetching ${index + 1} of ${pending.length}…`;
        const domain = normalizeLogoDomain(entry.url);
        if (!domain) continue;
        try {
          const logo = await invoke<string | null>('fetch_site_logo', { domain, provider: logoProvider });
          if (!logo) continue;
          const current = entries.find((saved) => saved.id === entry.id);
          if (!current || current.logo) continue;
          const updated = await invoke<Entry>('save_entry', { entry: { ...current, logo, logoMode: 'auto' } });
          entries = entries.map((saved) => saved.id === updated.id ? updated : saved);
          updatedCount += 1;
        } catch {
          /* Skip entries that cannot be fetched. */
        }
      }
      showToast(updatedCount ? `Added ${updatedCount} website ${updatedCount === 1 ? 'logo' : 'logos'}` : 'No website logos were found');
    } finally {
      logoBatchBusy = false;
      logoBatchProgress = '';
    }
  }

  function showDialog(dialog: AppDialog) {
    appDialog = dialog;
  }

  function showError(message: string, title = 'Something went wrong') {
    showDialog({ kind: 'error', title, message, confirmLabel: 'Got it' });
  }

  function showConfirmDialog(title: string, message: string, confirmLabel: string, onConfirm: () => void | Promise<void>) {
    showDialog({ kind: 'confirm', title, message, confirmLabel, cancelLabel: 'Cancel', onConfirm });
  }

  async function confirmAppDialog() {
    const dialog = appDialog;
    if (!dialog) return;
    appDialog = null;
    try {
      await dialog.onConfirm?.();
    } catch (cause) {
      showError(errorMessage(cause));
    }
  }

  function closeAppDialog() {
    appDialog = null;
  }

  async function setKeepUnlocked(enabled: boolean) {
    error = '';
    try {
      await invoke('set_keep_unlocked', { enabled });
      keepUnlocked = enabled;
      if (!enabled) {
        lastActivity = Date.now();
        autoLockRemaining = autoLockMs;
      }
    } catch (cause) {
      keepUnlocked = !enabled;
      showError(errorMessage(cause), 'Could not change unlock behavior');
    }
  }

  function setView(nextView: View) {
    if (nextView === view) return;
    const previousDetailKey = detailKey();
    rememberDetailScroll();
    view = nextView;
    if (nextView !== 'settings') {
      try { localStorage.setItem(filterStorageKey, nextView); } catch { /* Filter preference is optional. */ }
    }
    // The detail pane is keyed by detailKey(), so switching between All,
    // Favorites, and Authenticator keeps the current item mounted. Only
    // restore the scroll position when the detail pane actually changed.
    if (detailKey() !== previousDetailKey) void restoreDetailScroll(detailKey());
  }

  function setSortOrder(nextSortOrder: SortOrder) {
    sortOrder = nextSortOrder;
    try { localStorage.setItem(sortStorageKey, nextSortOrder); } catch { /* Sort preference is optional. */ }
  }

  async function refreshTotp(secret: string, entryId = selectedId) {
    try {
      const result = await invoke<TotpCode>('current_totp', { secret });
      if (selectedId !== entryId) return;
      totpCode = result.code;
      remaining = result.remaining;
      totpStep = result.step;
      lastTotpCounter = Math.floor(Date.now() / 1000 / result.step);
      totpError = '';
    } catch (cause) {
      if (selectedId !== entryId) return;
      totpCode = '';
      totpError = errorMessage(cause);
    }
  }

  async function lockNow() {
    if (mode !== 'ready' || locking) return;
    locking = true;
    try {
      await clearSecretClipboard();
      try {
        await invoke('lock_vault');
      } catch (cause) {
        showError(errorMessage(cause), 'Could not lock the vault');
      }
    } finally {
      keepUnlocked = false;
      entries = [];
      listLoading = false;
      detailScrollPositions.clear();
      selectedId = '';
      editing = blankEntry();
      createMenuOpen = false;
      editorOpen = false;
      importPreview = null;
      importBusy = false;
      restoreOpen = false;
      restorePassword = '';
      restoreError = '';
      totpCode = '';
      totpError = '';
      masterPassword = '';
      commandOpen = false;
      commandQuery = '';
      commandIndex = 0;
      nativeDialogOpen = false;
      copyNotice = false;
      clipboardDeadline = 0;
      clipboardRemaining = 0;
      hideRevealedPassword();
      autoLockRemaining = autoLockMs;
      mode = 'unlock';
      locking = false;
    }
  }

  function openCreateMenu() {
    if (view === 'settings') {
      setView('all');
    } else if (selectedId && window.matchMedia('(max-width: 800px)').matches) {
      backToList();
    }
    createMenuOpen = true;
    error = '';
  }

  function startNewEntry(kind: 'login' | 'creditCard' | 'note' | 'custom') {
    createMenuOpen = false;
    editing = { ...blankEntry(), kind };
    loginIdentifier = '';
    editPasswordVisible = false;
    showMoreEntryFields = false;
    editorOpen = true;
    error = '';
  }

  function openEditor(entry: Entry) {
    editing = { ...entry };
    loginIdentifier = entry.username || entry.email;
    editPasswordVisible = false;
    showMoreEntryFields = true;
    editorOpen = true;
    error = '';
  }

  function setEntryKind(kind: string) {
    editing.kind = kind;
    if (kind === 'login') loginIdentifier = editing.username || editing.email;
  }

  function entryNoun(kind: string): string {
    switch (kind) {
      case 'login': return 'login';
      case 'creditCard': return 'card';
      case 'note': return 'note';
      case 'alias': return 'email alias';
      case 'identity': return 'identity';
      default: return 'item';
    }
  }

  function composerSubmitLabel(): string {
    return `${editing.id ? 'Save' : 'Create'} ${entryNoun(editing.kind)}`;
  }

  function setLoginIdentifier(value: string) {
    loginIdentifier = value;
    if (value.includes('@')) {
      editing.email = value;
      editing.username = '';
    } else {
      editing.username = value;
      editing.email = '';
    }
  }

  async function saveEntry(event: SubmitEvent) {
    event.preventDefault();
    error = '';
    try {
      const wasEditing = !!editing.id;
      const saved = await invoke<Entry>('save_entry', { entry: editing });
      entries = [...entries.filter((entry) => entry.id !== saved.id), saved];
      if (wasEditing) markEntryUsed(saved.id);
      selectedId = saved.id;
      editorOpen = false;
      editPasswordVisible = false;
      hideRevealedPassword();
      if (saved.totpSecret) await refreshTotp(saved.totpSecret);
      showToast('Item saved', false, true);
      if (fetchLogosEnabled && !saved.logo && saved.url) void fetchAndAttachLogo(saved);
    } catch (cause) {
      error = errorMessage(cause);
    }
  }

  function removeEntry(entry: Entry) {
    showConfirmDialog(
      'Delete item?',
      `“${entry.title}” will be permanently removed from this vault. This cannot be undone.`,
      'Delete item',
      async () => {
        try {
          await invoke('delete_entry', { entryId: entry.id });
          entries = entries.filter((saved) => saved.id !== entry.id);
          const remainingUsage = { ...entryUsage };
          delete remainingUsage[entry.id];
          entryUsage = remainingUsage;
          try { localStorage.setItem(usageStorageKey, JSON.stringify(entryUsage)); } catch { /* Usage sorting is optional. */ }
          const next = entries[0];
          selectedId = next?.id ?? '';
          hideRevealedPassword();
          totpCode = '';
          totpError = '';
          if (next?.totpSecret) await refreshTotp(next.totpSecret, next.id);
          showToast('Item deleted');
        } catch (cause) {
          showError(errorMessage(cause), 'Could not delete this item');
        }
      },
    );
  }

  async function generateIntoEntry() {
    try {
      editing.password = await invoke<string>('generate_password', { length: 20, symbols: true });
    } catch (cause) {
      error = errorMessage(cause);
    }
  }

  async function scanTotpFromScreen() {
    if (qrScanning || locking || mode !== 'ready' || !editorOpen) return;
    error = '';
    qrScanning = true;
    try {
      const result = await invoke<{ value: string; label: string | null } | null>('scan_qr_from_screen');
      if (!result || mode !== 'ready' || !editorOpen) return;
      editing.totpSecret = result.value;
      showToast(result.label ? `2FA key captured from screen · ${result.label}` : '2FA key captured from screen', false, true);
      await tick();
      totpInput?.focus();
    } catch (cause) {
      if (mode === 'ready' && editorOpen) error = errorMessage(cause);
    } finally {
      qrScanning = false;
    }
  }

  async function toggleFavorite(entry: Entry) {
    try {
      const changed = await invoke<Entry>('save_entry', { entry: { ...entry, favorite: !entry.favorite } });
      entries = entries.map((saved) => saved.id === changed.id ? changed : saved);
    } catch (cause) {
      showError(errorMessage(cause), 'Could not update this favorite');
    }
  }

  function markEntryUsed(entryId: string) {
    entryUsage = { ...entryUsage, [entryId]: Math.max(Date.now(), (entryUsage[entryId] ?? 0) + 1) };
    try { localStorage.setItem(usageStorageKey, JSON.stringify(entryUsage)); } catch { /* Usage sorting is optional. */ }
  }

  async function copySecret(value: string, label: string, entry: Entry | undefined = selected) {
    const entryId = entry?.id;
    try {
      await navigator.clipboard.writeText(value);
      if (entryId) markEntryUsed(entryId);
      copied = label;
      clipboardValue = value;
      clipboardDeadline = Date.now() + 30_000;
      clipboardRemaining = 30;
      copyNotice = true;
      if (clipboardTimer) clearTimeout(clipboardTimer);
      clipboardTimer = setTimeout(() => void clearSecretClipboard(value), 30_000);
    } catch {
      showError('The clipboard could not be accessed. Check your system or browser clipboard permissions.', 'Clipboard access was blocked');
    }
  }

  async function clearSecretClipboard(expected = clipboardValue) {
    if (clipboardTimer) clearTimeout(clipboardTimer);
    clipboardTimer = undefined;
    clipboardDeadline = 0;
    clipboardRemaining = 0;
    copyNotice = false;
    if (!expected) return;
    try {
      if (await navigator.clipboard.readText() === expected) await navigator.clipboard.writeText('');
    } catch {
      // Clipboard access may be denied after the initial user gesture.
    }
    if (clipboardValue === expected) {
      clipboardValue = '';
      copied = '';
    }
  }

  function clearClipboardNow() {
    void clearSecretClipboard();
  }

  function togglePasswordReveal() {
    if (showPassword) {
      hideRevealedPassword();
      return;
    }
    showPassword = true;
    if (passwordRevealTimer) clearTimeout(passwordRevealTimer);
    passwordRevealTimer = setTimeout(() => {
      showPassword = false;
      passwordRevealTimer = undefined;
    }, 10_000);
  }

  function hideRevealedPassword() {
    showPassword = false;
    showCardNumber = false;
    showCardSecrets = false;
    if (passwordRevealTimer) clearTimeout(passwordRevealTimer);
    passwordRevealTimer = undefined;
  }

  function toggleCardNumber() {
    showCardNumber = !showCardNumber;
  }

  function toggleCardSecrets() {
    showCardSecrets = !showCardSecrets;
  }

  function maskedCardNumber(value: string): string {
    const compact = value.replace(/\s+/g, '');
    if (compact.length <= 8) return '•••• •••• •••• ••••';
    return `${compact.slice(0, 4)} •••• •••• ${compact.slice(-4)}`;
  }

  function formattedCardNumber(value: string): string {
    return value.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim();
  }

  function detailKey(): string {
    return view === 'settings' ? 'settings' : selectedId || 'welcome';
  }

  function rememberDetailScroll() {
    if (detailView) detailScrollPositions.set(detailKey(), detailView.scrollTop);
  }

  async function restoreDetailScroll(key = detailKey()) {
    await tick();
    requestAnimationFrame(() => {
      if (!detailView) return;
      detailView.scrollTo({ top: detailScrollPositions.get(key) ?? 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    });
  }

  async function handleCsv(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    nativeDialogOpen = false;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    error = '';
    try {
      const contents = await file.text();
      importPreview = await invoke<Preview>('preview_csv', { contents, existingEntries: entries });
    } catch (cause) {
      showError(errorMessage(cause), 'Could not read that CSV');
    }
  }

  async function confirmImport(mode: 'all' | 'skip' | 'update' = 'all') {
    if (!importPreview) return;
    importBusy = true;
    try {
      const result = await invoke<ImportResult>('import_entries', {
        entries: importPreview.entries,
        duplicateIds: importPreview.duplicateIds,
        duplicateMatches: importPreview.duplicateMatches,
        mode,
      });
      await loadEntries();
      importPreview = null;
      showToast(`Added ${result.added}, updated ${result.updated}, skipped ${result.skipped}`);
    } catch (cause) {
      showError(errorMessage(cause), 'Could not import these items');
    } finally {
      importBusy = false;
    }
  }

  async function exportBackup() {
    nativeDialogOpen = true;
    try {
      const path = await invoke<string | null>('export_backup');
      if (path) showToast('Encrypted backup saved', false, true);
    } catch (cause) {
      showError(errorMessage(cause), 'Could not export the backup');
    } finally {
      nativeDialogOpen = false;
    }
  }

  function openRestore() {
    restorePassword = '';
    restoreBusy = false;
    restoreError = '';
    restoreOpen = true;
  }

  function closeRestore() {
    restoreOpen = false;
    restoreError = '';
  }

  async function confirmRestore(event: SubmitEvent) {
    event.preventDefault();
    if (!restorePassword || restoreBusy) return;
    restoreError = '';
    restoreBusy = true;
    try {
      const restored = await invoke<boolean>('restore_backup', { masterPassword: restorePassword });
      restoreOpen = false;
      if (restored) {
        keepUnlocked = false;
        await loadEntries();
        mode = 'ready';
        showToast('Backup restored');
      }
    } catch (cause) {
      restoreError = errorMessage(cause);
    } finally {
      restoreBusy = false;
      restorePassword = '';
    }
  }

  function showToast(message: string, centered = false, check = false) {
    toast = message;
    toastCentered = centered;
    toastCheck = check;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast = '';
      toastCheck = false;
    }, centered ? 3000 : 2600);
  }

  function autoLockLabel(): string {
    if (keepUnlocked) return 'Unlocks with your system account';
    if (autoLockRemaining <= 0) return 'Locking now';
    if (autoLockRemaining <= autoLockWarningMs) return `Locks in ${Math.ceil(autoLockRemaining / 1000)}s`;
    return `Locks in ${Math.ceil(autoLockRemaining / 60000)} min`;
  }

  function stayUnlocked() {
    lastActivity = Date.now();
    autoLockRemaining = autoLockMs;
    showToast('Auto-lock paused for 15 minutes');
  }

  function fuzzyScore(query: string, text: string): number {
    const q = query.toLowerCase();
    const t = text.toLowerCase();
    if (!q) return 0;
    const direct = t.indexOf(q);
    if (direct !== -1) return 1000 - direct + q.length * 10;
    let queryIndex = 0;
    let score = 0;
    let lastMatch = -2;
    for (let index = 0; index < t.length && queryIndex < q.length; index += 1) {
      if (t[index] !== q[queryIndex]) continue;
      score += 1;
      if (index === lastMatch + 1) score += 2;
      if (index === 0 || /[\s\-_/.@]/.test(t[index - 1])) score += 3;
      lastMatch = index;
      queryIndex += 1;
    }
    return queryIndex === q.length ? score : -Infinity;
  }

  function buildPaletteCommands(query: string): PaletteCommand[] {
    const trimmed = query.trim();
    const addCommand: PaletteCommand = {
      id: 'add-item',
      label: 'Add item',
      hint: 'Create a new login, card, or note',
      icon: '+',
      run: () => openCreateMenu(),
    };
    const lockCommand: PaletteCommand = {
      id: 'lock-vault',
      label: 'Lock vault',
      hint: 'Clear the clipboard and lock immediately',
      icon: 'lock',
      run: () => lockNow(),
    };
    const itemCommands: PaletteCommand[] = [];
    const matches = entries
      .map((entry) => ({
        entry,
        score: trimmed ? fuzzyScore(trimmed, `${entry.title} ${entry.username} ${entry.email} ${entry.url} ${entry.notes} ${entry.sourceVault}`) : 0,
      }))
      .filter(({ score }) => Number.isFinite(score))
      .sort((left, right) => right.score - left.score || titleCollator.compare(left.entry.title, right.entry.title))
      .slice(0, trimmed ? 5 : 4);
    for (const { entry } of matches) {
      itemCommands.push({
        id: `open-${entry.id}`,
        label: entry.title,
        hint: `${itemKindLabel(entry.kind, !!entry.totpSecret)} · Open item`,
        icon: itemIcon(entry),
        run: () => selectEntry(entry),
      });
      if (entry.password) {
        itemCommands.push({
          id: `copy-${entry.id}`,
          label: `Copy password · ${entry.title}`,
          hint: 'Clears from the clipboard after 30 seconds',
          icon: '⧉',
          run: () => copySecret(entry.password, 'password', entry),
        });
      }
      const url = externalUrl(entry.url);
      if (url) {
        itemCommands.push({
          id: `url-${entry.id}`,
          label: `Open URL · ${entry.title}`,
          hint: entry.url,
          icon: '↗',
          run: () => openUrl(url),
        });
      }
    }
    const statics = [addCommand, lockCommand].filter((command) => !trimmed || Number.isFinite(fuzzyScore(trimmed, `${command.label} ${command.hint}`)));
    return trimmed ? [...itemCommands, ...statics] : [...statics, ...itemCommands];
  }

  function openCommandPalette() {
    commandOpen = true;
    commandQuery = '';
    commandIndex = 0;
    void tick().then(() => commandInput?.focus());
  }

  function closeCommandPalette() {
    commandOpen = false;
    commandQuery = '';
    commandIndex = 0;
    commandResults = [];
  }

  function revealActiveCommand() {
    void tick().then(() => {
      commandList?.querySelector<HTMLElement>('.command-item.active')?.scrollIntoView({ block: 'nearest' });
    });
  }

  function handleCommandKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (commandResults.length) commandIndex = (commandIndex + 1) % commandResults.length;
      revealActiveCommand();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (commandResults.length) commandIndex = (commandIndex - 1 + commandResults.length) % commandResults.length;
      revealActiveCommand();
    } else if (event.key === 'Home') {
      event.preventDefault();
      commandIndex = 0;
      revealActiveCommand();
    } else if (event.key === 'End') {
      event.preventDefault();
      commandIndex = Math.max(0, commandResults.length - 1);
      revealActiveCommand();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const command = commandResults[commandIndex];
      if (command) void runPaletteCommand(command);
    }
  }

  async function runPaletteCommand(command: PaletteCommand) {
    closeCommandPalette();
    await command.run();
  }

  function errorMessage(cause: unknown): string {
    return typeof cause === 'string' ? cause : cause instanceof Error ? cause.message : 'Something went wrong.';
  }

  function initials(title: string): string {
    return title.trim().slice(0, 1).toUpperCase() || '•';
  }

  function itemKindLabel(kind: string, hasTotp = false): string {
    const label = kindLabels[kind] ?? 'Imported item';
    return kind === 'login' && hasTotp ? `${label} · Authenticator enabled` : label;
  }

  function itemIcon(entry: Entry): string {
    if (entry.kind === 'note') return '▧';
    if (entry.kind === 'alias') return '@';
    if (entry.kind === 'creditCard') return '$';
    if (entry.kind === 'identity') return 'ID';
    return initials(entry.title);
  }

  function externalUrl(value: string): string | null {
    try {
      const url = new URL(value.includes('://') ? value : `https://${value}`);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
    } catch {
      return null;
    }
  }

  function dialogAction(node: HTMLElement, onClose: () => void) {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = () => Array.from(node.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )).filter((element) => element.offsetParent !== null);
    const initial = node.querySelector<HTMLElement>('[data-autofocus]') ?? node.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select') ?? focusable()[0] ?? node;
    initial.focus();
    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (items.length === 0) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (!node.contains(document.activeElement)) {
        event.preventDefault();
        firstItem.focus();
        return;
      }
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    node.addEventListener('keydown', handleKeydown);
    return {
      destroy() {
        node.removeEventListener('keydown', handleKeydown);
        previouslyFocused?.focus();
      },
    };
  }

  function createMenuAction(node: HTMLElement) {
    const button = node.closest('.create-menu-anchor')?.querySelector<HTMLElement>('.add-button');
    const items = () => Array.from(node.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const focusAt = (index: number) => {
      const list = items();
      if (!list.length) return;
      list[(index + list.length) % list.length]?.focus();
    };
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (node.contains(target) || button?.contains(target)) return;
      createMenuOpen = false;
    };
    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        createMenuOpen = false;
        button?.focus();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return;
      event.preventDefault();
      const list = items();
      if (!list.length) return;
      const current = list.indexOf(document.activeElement as HTMLElement);
      if (event.key === 'Home') focusAt(0);
      else if (event.key === 'End') focusAt(list.length - 1);
      else focusAt(current < 0 ? (event.key === 'ArrowDown' ? 0 : list.length - 1) : current + (event.key === 'ArrowDown' ? 1 : -1));
    };
    window.addEventListener('pointerdown', handlePointerDown);
    node.addEventListener('keydown', handleKeydown);
    focusAt(0);
    return {
      destroy() {
        window.removeEventListener('pointerdown', handlePointerDown);
        node.removeEventListener('keydown', handleKeydown);
      },
    };
  }
</script>

{#snippet lockIcon(size = 16)}
  <svg class="lock-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <rect x="4.5" y="10" width="15" height="10.5" rx="2.4"></rect>
    <path d="M8 10V7.5a4 4 0 0 1 8 0V10"></path>
    <circle cx="12" cy="15.2" r="1.1" fill="currentColor" stroke="none"></circle>
    <path d="M12 16.3v2"></path>
  </svg>
{/snippet}

{#snippet itemLogo(entry: Entry, detail = false)}
  <span class={detail ? 'detail-item-icon' : 'entry-icon'} class:note-icon={entry.kind === 'note' || entry.kind === 'alias'} class:has-image={!!entry.logo}>
    {#if entry.logo}
      <img class="item-logo-image" src={entry.logo} alt="" onerror={(event) => { (event.currentTarget as HTMLImageElement).style.display = 'none'; }} />
    {:else}
      <span class="item-logo-fallback" style={`--logo-hue:${monogramHue(entry.title || entry.url)}`}>{itemIcon(entry)}</span>
    {/if}
    {#if entry.totpSecret}<span class="item-logo-badge" aria-label="Authenticator enabled">◷</span>{/if}
  </span>
{/snippet}

<div class="app-root">
{#if mode === 'loading'}
  <main class="gate loading-gate" in:fade={{ duration: reducedMotion ? 0 : motion.base }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
    <div class="vault-loader" role="status" aria-live="polite">
      <div class="loader-orbit" aria-hidden="true"><i></i><i></i><i></i><span class="loader-brand"><span class="brand-glyph">p</span></span></div>
      <p class="loader-label">Opening your vault…</p>
      <p class="loader-sub">Decrypting locally on this device</p>
    </div>
  </main>
{:else if mode === 'create' || mode === 'unlock'}
  <main class="gate" in:fade={{ duration: reducedMotion ? 0 : motion.base }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
    <div class="gate-card">
      <div class="brand-lockup"><span class="brand-mark"><span class="brand-glyph">p</span></span><span>passvault</span></div>
      <span class="eyebrow">PRIVATE BY DESIGN</span>
      <h1>{mode === 'create' ? 'Your passwords, under your control.' : 'Welcome back.'}</h1>
      <p class="gate-copy">{mode === 'create' ? 'Create a strong master password. It encrypts your vault and is never sent anywhere.' : 'Unlock your encrypted vault. Your data stays on this device.'}</p>
      <form onsubmit={submitVault} class="gate-form">
        <label for="master-password">Master password</label>
        <input id="master-password" type="password" bind:value={masterPassword} autocomplete={mode === 'create' ? 'new-password' : 'current-password'} required />
        {#if mode === 'create'}
          <label for="confirm-password">Confirm master password</label>
          <input id="confirm-password" type="password" bind:value={confirmPassword} autocomplete="new-password" required />
          <p class="field-hint">At least 12 characters. There is no password reset.</p>
        {/if}
        {#if error}<p class="error-message">{error}</p>{/if}
        <button class="primary-button full-width" type="submit">{mode === 'create' ? 'Create encrypted vault' : 'Unlock vault'} <span aria-hidden="true">↗</span></button>
        {#if mode === 'unlock'}<button type="button" class="secondary-button full-width" onclick={openRestore}><span>Restore from backup</span><span aria-hidden="true">↥</span></button>{/if}
      </form>
      <div class="local-note"><span class="status-dot"></span>Stored only on this device</div>
    </div>
    <div class="gate-foot">Local vault · End-to-end encrypted at rest · No account required</div>
  </main>
{:else}
  <main class="app-shell" class:settings-mode={view === 'settings'} in:fade={{ duration: reducedMotion ? 0 : motion.slow }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
    <aside class="sidebar">
      <div class="brand-lockup sidebar-brand"><span class="brand-mark"><span class="brand-glyph">p</span></span><span class="brand-name">passvault</span></div>
      <div class="search-box">
        <span class="search-icon">⌕</span>
        <input bind:this={searchInput} bind:value={search} placeholder="Search vault" aria-label="Search vault" aria-keyshortcuts="/ Control+K" />
        <button class="search-shortcut" type="button" title="Open command palette (Ctrl+K)" aria-label="Open command palette" onclick={openCommandPalette}>Ctrl K</button>
      </div>
      <div class="nav-label">YOUR VAULT</div>
      <nav class="primary-nav" aria-label="Vault views">
        <button class:active={view === 'all'} title="All items" onclick={() => setView('all')}><span class="nav-icon">▤</span><span class="nav-text">All items</span><span class="nav-count">{entries.length}</span></button>
        <button class:active={view === 'favorites'} title="Favorites" onclick={() => setView('favorites')}><span class="nav-icon">☆</span><span class="nav-text">Favorites</span></button>
        <button class:active={view === 'authenticator'} title="Authenticator" onclick={() => setView('authenticator')}><span class="nav-icon">◷</span><span class="nav-text">Authenticator</span></button>
        <button class:active={view === 'settings'} title="Settings" onclick={() => setView('settings')}><span class="nav-icon">⚙</span><span class="nav-text">Settings</span></button>
      </nav>
      <div class="sidebar-bottom">
        <button class="side-action" title="Export encrypted backup" onclick={exportBackup}><span>↓</span><span class="side-text">Export encrypted backup</span></button>
        <button class="side-action" title="Restore from backup" onclick={openRestore}><span>↥</span><span class="side-text">Restore from backup</span></button>
        <div class="sidebar-footer">
          <span class="avatar">P</span>
          <span class="footer-copy"><strong>On this device</strong><small>Vault is unlocked</small></span>
          <button class="icon-button lock-button" aria-label="Lock vault" title="Lock vault" onclick={lockNow}>{@render lockIcon(16)}</button>
        </div>
      </div>
    </aside>

    <section class="list-pane" aria-label="Vault items">
      <header class="list-header">
        <div><span class="eyebrow">YOUR PASSWORDS</span><h1>{view === 'favorites' ? 'Favorites' : view === 'authenticator' ? 'Authenticator' : 'All items'}</h1></div>
        <div class="create-menu-anchor">
          <button class="add-button" aria-label="Add item" title="Add item" aria-haspopup="menu" aria-expanded={createMenuOpen} onclick={() => createMenuOpen = !createMenuOpen}><span class="add-glyph">+</span></button>
          {#if createMenuOpen}
            <div class="create-menu" role="menu" aria-label="Create item" use:createMenuAction in:fly={{ y: reducedMotion ? 0 : -6, duration: reducedMotion ? 0 : motion.fast, easing: easeOut }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
              <button type="button" class="create-menu-item login" role="menuitem" onclick={() => startNewEntry('login')}><span class="create-menu-icon" aria-hidden="true">♙</span><span>Login</span></button>
              <button type="button" class="create-menu-item card" role="menuitem" onclick={() => startNewEntry('creditCard')}><span class="create-menu-icon" aria-hidden="true">$</span><span>Card</span></button>
              <button type="button" class="create-menu-item note" role="menuitem" onclick={() => startNewEntry('note')}><span class="create-menu-icon" aria-hidden="true">▧</span><span>Note</span></button>
              <button type="button" class="create-menu-item other" role="menuitem" onclick={() => startNewEntry('custom')}><span class="create-menu-icon" aria-hidden="true">◇</span><span>Other</span></button>
            </div>
          {/if}
        </div>
      </header>
      <div class="list-caption">
        <span>{filteredEntries.length} {filteredEntries.length === 1 ? 'ITEM' : 'ITEMS'}</span>
        <div class="sort-toggle" role="group" aria-label="Sort items">
          <button class:active={sortOrder === 'alphabetical'} aria-pressed={sortOrder === 'alphabetical'} onclick={() => setSortOrder('alphabetical')}>A-Z</button>
          <button class:active={sortOrder === 'latest-used'} aria-pressed={sortOrder === 'latest-used'} onclick={() => setSortOrder('latest-used')}>Latest used</button>
        </div>
      </div>
      <div class="entry-list" aria-busy={listLoading}>
        {#if listLoading}
          {#each [0, 1, 2, 3, 4] as row (row)}
            <div class="skeleton-row" aria-hidden="true">
              <span class="skeleton-icon"></span>
              <span class="skeleton-lines"><span class="skeleton-line"></span><span class="skeleton-line short"></span></span>
            </div>
          {/each}
        {:else}
          {#each filteredEntries as entry (entry.id)}
            <button class="entry-row" class:selected={selectedId === entry.id} onclick={() => selectEntry(entry)} animate:flip={{ duration: reducedMotion ? 0 : motion.base, easing: easeOut }}>
              {@render itemLogo(entry)}
              <span class="entry-copy"><strong>{entry.title}</strong><small>{entry.username || entry.email || entry.url || itemKindLabel(entry.kind, !!entry.totpSecret)}</small></span>
              {#if entry.favorite}<span class="favorite-star" aria-label="Favorite">★</span>{/if}
            </button>
          {:else}
            <div class="empty-list">
              <span class="empty-illustration" aria-hidden="true"><i></i><i></i><span>◇</span></span>
              <strong>{search ? 'No matches found' : 'Your vault is ready'}</strong>
              <p>{search ? 'Try a different search.' : 'Import a CSV from Settings or add your first item.'}</p>
            </div>
          {/each}
        {/if}
      </div>
      <div class="list-bottom"><span class="status-dot"></span>Encrypted on this device</div>
    </section>

    <section class="detail-pane" aria-label="Item details">
      {#key view === 'settings' ? 'settings' : selectedId || 'welcome'}
        {#if view === 'settings'}
          <div class="detail-view" in:fly={{ y: reducedMotion ? 0 : 10, duration: reducedMotion ? 0 : motion.base, easing: easeOut }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }} bind:this={detailView}>
            <div class="settings-screen">
          <header class="settings-heading">
            <span class="eyebrow">PERSONALIZE YOUR VAULT</span>
            <h2>Settings</h2>
            <p>Make Passvault feel like yours. Your appearance preference stays on this device.</p>
          </header>
          <section class="settings-section" aria-labelledby="appearance-title">
            <div class="settings-section-heading">
              <div><h3 id="appearance-title">Appearance</h3><p>Follow your system or choose a palette. Appearance stays on this device.</p></div>
              <span class="settings-section-icon">◐</span>
            </div>
            <div class="theme-options" role="group" aria-label="Appearance theme">
              <button class="theme-choice" class:chosen={themePreference.mode === 'system'} aria-pressed={themePreference.mode === 'system'} onclick={setSystemTheme}>
                <span class="theme-preview" aria-hidden="true" style={themePreviewStyle(systemThemePreview())}>
                  <i style={`background:${systemThemePreview().sidebar}`}></i>
                  <i style={`background:${systemThemePreview().surface}`}></i>
                  <i style={`background:${systemThemePreview().accent}`}></i>
                </span>
                <span class="theme-choice-copy"><strong>System</strong><small>Matches Windows or Linux appearance</small></span>
                <span class="theme-check">{themePreference.mode === 'system' ? '✓' : ''}</span>
              </button>
              {#each THEME_PRESETS as option (option.id)}
                <button class="theme-choice" class:chosen={isPresetChosen(option.id)} aria-pressed={isPresetChosen(option.id)} onclick={() => setPresetTheme(option.id)}>
                  <span class="theme-preview" aria-hidden="true" style={themePreviewStyle(option.preview)}>
                    <i style={`background:${option.preview.sidebar}`}></i>
                    <i style={`background:${option.preview.surface}`}></i>
                    <i style={`background:${option.preview.accent}`}></i>
                  </span>
                  <span class="theme-choice-copy"><strong>{option.name}</strong><small>{option.description}</small></span>
                  <span class="theme-check">{isPresetChosen(option.id) ? '✓' : ''}</span>
                </button>
              {/each}
            </div>
            <div class="custom-theme-heading">
              <div><h4>Your themes</h4><p>Build a palette from scratch and keep it on this device.</p></div>
              <button class="secondary-button" type="button" onclick={openNewTheme}>+ New theme</button>
            </div>
            {#if customThemes.length}
              <div class="theme-options" role="group" aria-label="Custom themes">
                {#each customThemes as custom (custom.id)}
                  <div class="custom-theme-card">
                    <button class="theme-choice" class:chosen={isCustomChosen(custom.id)} aria-pressed={isCustomChosen(custom.id)} onclick={() => setCustomTheme(custom.id)}>
                      <span class="theme-preview" aria-hidden="true" style={themePreviewStyle(previewForColors(custom.colors))}>
                        <i style={`background:${custom.colors.sidebarBackground}`}></i>
                        <i style={`background:${custom.colors.surface}`}></i>
                        <i style={`background:${custom.colors.accent}`}></i>
                      </span>
                      <span class="theme-choice-copy"><strong>{custom.name}</strong><small>{custom.base === 'dark' ? 'Custom dark' : 'Custom light'} palette</small></span>
                      <span class="theme-check">{isCustomChosen(custom.id) ? '✓' : ''}</span>
                    </button>
                    <div class="custom-theme-actions">
                      <button type="button" class="text-action" aria-label={`Edit ${custom.name}`} title={`Edit ${custom.name}`} onclick={() => openEditTheme(custom)}>Edit</button>
                    </div>
                  </div>
                {/each}
              </div>
            {:else}
              <p class="theme-empty">No custom themes yet. Create one to make Passvault yours.</p>
            {/if}
          </section>
          <section class="settings-section" aria-labelledby="logos-title">
            <div class="settings-section-heading">
              <div><h3 id="logos-title">Item logos</h3><p>Show website logos next to your items.</p></div>
              <span class="settings-section-icon">▧</span>
            </div>
            <label class="keep-unlocked-choice">
              <input type="checkbox" bind:checked={fetchLogosEnabled} onchange={(event) => setFetchLogosEnabled(event.currentTarget.checked)} />
              <span class="keep-unlocked-copy"><strong>Fetch website logos automatically</strong><small>When you save an item with a website, Passvault fetches its logo in the background. Off by default.</small></span>
            </label>
            <div class="settings-inline-control">
              <label for="logo-provider">Logo source</label>
              <select id="logo-provider" value={logoProvider} onchange={(event) => setLogoProvider(event.currentTarget.value as LogoProvider)}>
                <option value="icon_horse">Icon Horse</option>
                <option value="google">Google favicons</option>
              </select>
              <button class="secondary-button" type="button" disabled={logoBatchBusy} onclick={fetchMissingLogos}>{logoBatchBusy ? (logoBatchProgress || 'Working…') : 'Fetch missing logos'}</button>
            </div>
            <p class="unlock-note">Only the website domain is sent to the selected provider; no vault data is shared. Fetched logos are stored in your encrypted vault. You can also fetch or upload a logo in the item editor.</p>
          </section>
          <section class="settings-section" aria-labelledby="unlock-title">
            <div class="settings-section-heading">
              <div><h3 id="unlock-title">Unlock behavior</h3><p>Choose when Passvault asks for your master password.</p></div>
              <span class="settings-section-icon">{@render lockIcon(16)}</span>
            </div>
            <label class="keep-unlocked-choice">
              <input type="checkbox" bind:checked={keepUnlocked} onchange={(event) => void setKeepUnlocked(event.currentTarget.checked)} />
              <span class="keep-unlocked-copy"><strong>Keep unlocked between launches</strong><small>Use your system account to protect the vault key and unlock automatically at startup.</small></span>
            </label>
            <p class="unlock-note">While enabled, inactivity will not lock the vault. Anyone with access to your system account can open it. Use the Lock button to lock now and turn this setting off.</p>
          </section>
          <section class="settings-section" aria-labelledby="import-title">
            <div class="settings-section-heading">
              <div><h3 id="import-title">Import data</h3><p>Bring your saved logins into Passvault.</p></div>
              <span class="settings-section-icon">↥</span>
            </div>
            <label class="import-button">
              <span class="import-icon">↥</span>
              <span><strong>Import from Proton Pass</strong><small>Select your Proton Pass CSV export</small></span>
              <span class="import-arrow">→</span>
              <input type="file" accept=".csv,text/csv" onclick={() => nativeDialogOpen = true} onchange={handleCsv} />
            </label>
          </section>
          <p class="settings-note"><span class="status-dot"></span>Theme changes never affect vault encryption or stored passwords.</p>
            </div>
          </div>
      {:else if selected}
        <div class="detail-view" in:fly={{ y: reducedMotion ? 0 : 10, duration: reducedMotion ? 0 : motion.base, easing: easeOut }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }} bind:this={detailView}>
        <header class="detail-toolbar">
          <button class="mobile-back" aria-label="Back to item list" onclick={backToList}>‹</button>
          <div class="breadcrumb">All items <span>/</span> <strong>{selected.title}</strong></div>
          <div class="toolbar-actions">
            <button class="icon-button" title="Edit item" aria-label="Edit item" onclick={() => openEditor(selected!)}>✎</button>
            <button class="icon-button danger-hover" title="Delete item" aria-label="Delete item" onclick={() => removeEntry(selected!)}>⌫</button>
          </div>
        </header>
        <div class="detail-content">
          <div class="item-heading">
            {@render itemLogo(selected, true)}
            <div><h2>{selected.title}</h2><p>{itemKindLabel(selected.kind, !!selected.totpSecret)}</p></div>
            <button class="favorite-toggle" class:marked={selected.favorite} aria-label={selected.favorite ? 'Remove favorite' : 'Add favorite'} title="Toggle favorite" onclick={() => toggleFavorite(selected!)}>{selected.favorite ? '★' : '☆'}</button>
          </div>

          {#if selected.totpSecret}
            <div class="totp-card">
              <span class="totp-icon">◷</span>
              <div class="totp-content">
                <div class="totp-heading"><span class="totp-label">2FA TOKEN (TOTP)</span></div>
                {#if totpCode}
                  <div class="totp-code-row"><strong class="totp-code">{totpCode.slice(0, Math.floor(totpCode.length / 2))} {totpCode.slice(Math.floor(totpCode.length / 2))}</strong><button class="copy-code" class:done={copied === 'code'} onclick={() => copySecret(totpCode, 'code')}><span>{copied === 'code' ? 'Copied' : 'Copy'}</span><span class="copy-feedback" class:done={copied === 'code'} aria-hidden="true"><svg viewBox="0 0 16 16"><rect class="glyph-copy" x="5.5" y="5.5" width="7.5" height="7.5" rx="2"></rect><path class="glyph-check" d="M3.5 8.5 6.5 11.5 12.5 5"></path></svg></span></button></div>
                  <p class="totp-caption">Refreshes in {remaining}s</p>
                {:else}<p class="totp-error">{totpError || 'Reading authenticator…'}</p>{/if}
              </div>
              <span class="totp-ring" style={`--progress: ${(remaining / totpStep) * 100}%`} role="timer" aria-label={`Code refreshes in ${remaining} seconds`}><span>{remaining}</span></span>
            </div>
          {/if}

          <div class="detail-fields">
            {#if selected.kind === 'creditCard'}
              {#if selected.cardHolder}<div class="detail-field"><button class="field-copy-surface" aria-label="Copy name on card" onclick={() => copySecret(selected!.cardHolder, 'cardHolder')}></button><div class="field-top"><span>NAME ON CARD</span><span class="copy-feedback" class:done={copied === 'cardHolder'} aria-hidden="true"><svg viewBox="0 0 16 16"><rect class="glyph-copy" x="5.5" y="5.5" width="7.5" height="7.5" rx="2"></rect><path class="glyph-check" d="M3.5 8.5 6.5 11.5 12.5 5"></path></svg></span></div><p class="detail-value">{selected.cardHolder}</p></div>{/if}
              {#if selected.cardNumber}<div class="detail-field"><button class="field-copy-surface" aria-label="Copy card number" onclick={() => copySecret(selected!.cardNumber, 'cardNumber')}></button><div class="field-top"><span>CARD NUMBER</span><div class="field-meta"><span class="copy-feedback" class:done={copied === 'cardNumber'} aria-hidden="true"><svg viewBox="0 0 16 16"><rect class="glyph-copy" x="5.5" y="5.5" width="7.5" height="7.5" rx="2"></rect><path class="glyph-check" d="M3.5 8.5 6.5 11.5 12.5 5"></path></svg></span><div class="field-actions"><button onclick={toggleCardNumber}>{showCardNumber ? 'Hide' : 'Reveal'}</button></div></div></div><p class="detail-value card-number-value">{showCardNumber ? formattedCardNumber(selected.cardNumber) : maskedCardNumber(selected.cardNumber)}</p></div>{/if}
              {#if selected.cardExpiry}<div class="detail-field"><button class="field-copy-surface" aria-label="Copy expiration date" onclick={() => copySecret(selected!.cardExpiry, 'cardExpiry')}></button><div class="field-top"><span>EXPIRATION DATE</span><span class="copy-feedback" class:done={copied === 'cardExpiry'} aria-hidden="true"><svg viewBox="0 0 16 16"><rect class="glyph-copy" x="5.5" y="5.5" width="7.5" height="7.5" rx="2"></rect><path class="glyph-check" d="M3.5 8.5 6.5 11.5 12.5 5"></path></svg></span></div><p class="detail-value">{selected.cardExpiry}</p></div>{/if}
              {#if selected.cardCvv}<div class="detail-field"><button class="field-copy-surface" aria-label="Copy security code" onclick={() => copySecret(selected!.cardCvv, 'cardCvv')}></button><div class="field-top"><span>SECURITY CODE</span><div class="field-meta"><span class="copy-feedback" class:done={copied === 'cardCvv'} aria-hidden="true"><svg viewBox="0 0 16 16"><rect class="glyph-copy" x="5.5" y="5.5" width="7.5" height="7.5" rx="2"></rect><path class="glyph-check" d="M3.5 8.5 6.5 11.5 12.5 5"></path></svg></span><div class="field-actions"><button onclick={toggleCardSecrets}>{showCardSecrets ? 'Hide' : 'Reveal'}</button></div></div></div><p class="detail-value secret-value" class:revealed={showCardSecrets}>{showCardSecrets ? selected.cardCvv : '••••'}</p></div>{/if}
              {#if selected.cardPin}<div class="detail-field"><button class="field-copy-surface" aria-label="Copy PIN" onclick={() => copySecret(selected!.cardPin, 'cardPin')}></button><div class="field-top"><span>PIN</span><div class="field-meta"><span class="copy-feedback" class:done={copied === 'cardPin'} aria-hidden="true"><svg viewBox="0 0 16 16"><rect class="glyph-copy" x="5.5" y="5.5" width="7.5" height="7.5" rx="2"></rect><path class="glyph-check" d="M3.5 8.5 6.5 11.5 12.5 5"></path></svg></span><div class="field-actions"><button onclick={toggleCardSecrets}>{showCardSecrets ? 'Hide' : 'Reveal'}</button></div></div></div><p class="detail-value secret-value" class:revealed={showCardSecrets}>{showCardSecrets ? selected.cardPin : '••••'}</p></div>{/if}
            {/if}
            {#if selected.username}<div class="detail-field"><button class="field-copy-surface" aria-label="Copy username" onclick={() => copySecret(selected!.username, 'username')}></button><div class="field-top"><span>USERNAME</span><span class="copy-feedback" class:done={copied === 'username'} aria-hidden="true"><svg viewBox="0 0 16 16"><rect class="glyph-copy" x="5.5" y="5.5" width="7.5" height="7.5" rx="2"></rect><path class="glyph-check" d="M3.5 8.5 6.5 11.5 12.5 5"></path></svg></span></div><p class="detail-value">{selected.username}</p></div>{/if}
            {#if selected.email}<div class="detail-field"><button class="field-copy-surface" aria-label="Copy email" onclick={() => copySecret(selected!.email, 'email')}></button><div class="field-top"><span>EMAIL</span><span class="copy-feedback" class:done={copied === 'email'} aria-hidden="true"><svg viewBox="0 0 16 16"><rect class="glyph-copy" x="5.5" y="5.5" width="7.5" height="7.5" rx="2"></rect><path class="glyph-check" d="M3.5 8.5 6.5 11.5 12.5 5"></path></svg></span></div><p class="detail-value">{selected.email}</p></div>{/if}
            {#if selected.password}<div class="detail-field"><button class="field-copy-surface" aria-label="Copy password" onclick={() => copySecret(selected!.password, 'password')}></button><div class="field-top"><span>PASSWORD</span><div class="field-meta"><span class="copy-feedback" class:done={copied === 'password'} aria-hidden="true"><svg viewBox="0 0 16 16"><rect class="glyph-copy" x="5.5" y="5.5" width="7.5" height="7.5" rx="2"></rect><path class="glyph-check" d="M3.5 8.5 6.5 11.5 12.5 5"></path></svg></span><div class="field-actions"><button onclick={togglePasswordReveal}>{showPassword ? 'Hide' : 'Reveal'}</button></div></div></div><p class="detail-value secret-value" class:revealed={showPassword}>{showPassword ? selected.password : '••••••••••••••••'}</p>{#if showPassword}<span class="reveal-countdown">Hides automatically</span>{/if}</div>{/if}
            {#if selected.url}<div class="detail-field"><button class="field-copy-surface" aria-label="Copy website address" onclick={() => copySecret(selected!.url, 'url')}></button><div class="field-top"><span>WEBSITE</span><div class="field-meta"><span class="copy-feedback" class:done={copied === 'url'} aria-hidden="true"><svg viewBox="0 0 16 16"><rect class="glyph-copy" x="5.5" y="5.5" width="7.5" height="7.5" rx="2"></rect><path class="glyph-check" d="M3.5 8.5 6.5 11.5 12.5 5"></path></svg></span><button title="Open website" onclick={() => { const url = externalUrl(selected!.url); if (url) void openUrl(url); }}>Open ↗</button></div></div><p class="detail-value">{selected.url}</p></div>{/if}
            {#if selected.notes}<div class="detail-field notes-field"><button class="field-copy-surface" aria-label="Copy notes" onclick={() => copySecret(selected!.notes, 'notes')}></button><div class="field-top"><span>NOTES</span><span class="copy-feedback" class:done={copied === 'notes'} aria-hidden="true"><svg viewBox="0 0 16 16"><rect class="glyph-copy" x="5.5" y="5.5" width="7.5" height="7.5" rx="2"></rect><path class="glyph-check" d="M3.5 8.5 6.5 11.5 12.5 5"></path></svg></span></div><p class="detail-value">{selected.notes}</p></div>{/if}
            {#if selected.sourceVault}<div class="detail-field"><div class="field-top"><span>SOURCE VAULT</span></div><p>{selected.sourceVault}</p></div>{/if}
            {#if !selected.username && !selected.email && !selected.password && !selected.url && !selected.notes && !selected.totpSecret && !selected.cardNumber && !selected.cardHolder && !selected.cardExpiry && !selected.cardCvv && !selected.cardPin && !selected.sourceVault}<div class="detail-empty">Nothing saved in this item yet.</div>{/if}
          </div>
          <div class="detail-security"><span class="security-check">✓</span><span>Encrypted and stored locally</span><span class="detail-separator">·</span><span class:security-warning={!keepUnlocked && autoLockRemaining <= autoLockWarningMs}>{autoLockLabel()}</span>{#if !keepUnlocked && !autoLockPaused}<span class="autolock-meter" aria-hidden="true"><span style={`width:${Math.round((autoLockRemaining / autoLockMs) * 100)}%`}></span></span>{/if}</div>
        </div>
        </div>
      {:else}
        <div class="detail-view welcome-view" in:fly={{ y: reducedMotion ? 0 : 10, duration: reducedMotion ? 0 : motion.base, easing: easeOut }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }} bind:this={detailView}>
          <div class="welcome-detail"><div class="welcome-glyph">p</div><span class="eyebrow">YOUR DIGITAL KEYS, ORGANIZED</span><h2>A calmer place<br />for your passwords.</h2><p>Select an item to view it, or start by adding your first item.</p><button class="primary-button" onclick={openCreateMenu}>Add your first item <span>↗</span></button></div>
        </div>
      {/if}
      {/key}
    </section>

    {#if lockWarning}
      <div class="lock-warning" role="status" transition:fly={{ y: reducedMotion ? 0 : 12, duration: reducedMotion ? 0 : motion.base, easing: easeOut }}>
        <span class="lock-warning-dot" aria-hidden="true"></span>
        <span>Vault locks in <strong>{autoLockSeconds}s</strong></span>
        <button type="button" onclick={stayUnlocked}>Stay unlocked</button>
      </div>
    {/if}
    {#if toast}
      <div class="toast" class:copy-toast={toastCentered} role="status" transition:fly={{ y: reducedMotion ? 0 : 12, duration: reducedMotion ? 0 : motion.base, easing: easeOut }}>
        {#if toastCheck}<span class="toast-check" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 5"></path></svg></span>{/if}
        <span>{toast}</span>
      </div>
    {/if}
    {#if copyNotice && clipboardValue}
      <div class="toast copy-toast security-toast" role="status" transition:fly={{ y: reducedMotion ? 0 : 12, duration: reducedMotion ? 0 : motion.base, easing: easeOut }}>
        <span class="toast-check" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 5"></path></svg></span>
        <div class="copy-toast-copy"><strong>Copied to clipboard</strong><small>Cleared in {clipboardRemaining}s</small></div>
        <span class="countdown-ring" style={`--progress: ${(clipboardRemaining / 30) * 100}%`} role="timer" aria-label={`Clipboard clears in ${clipboardRemaining} seconds`}><span>{clipboardRemaining}</span></span>
        <button type="button" class="toast-action" onclick={clearClipboardNow}>Clear now</button>
      </div>
    {/if}
  </main>
{/if}

{#if editorOpen}
  <div class="modal-backdrop composer-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) editorOpen = false; }} in:fade={{ duration: reducedMotion ? 0 : motion.fast }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
    <datalist id="saved-email-suggestions">
      {#each emailSuggestions as email}<option value={email}></option>{/each}
    </datalist>
    <div class="modal composer-modal" role="dialog" aria-modal="true" aria-labelledby="editor-title" tabindex="-1" use:dialogAction={() => editorOpen = false}>
      <form onsubmit={saveEntry} class="editor-form composer-form">
        <header class="composer-topbar">
          <button type="button" class="composer-close" aria-label="Close" onclick={() => editorOpen = false}>×</button>
          <span class="composer-kind">{editing.id ? 'Editing' : 'New'} {itemKindLabel(editing.kind, false)}</span>
          <button type="submit" class="primary-button composer-submit">{composerSubmitLabel()}</button>
        </header>
        <h2 id="editor-title" class="sr-only">{editing.id ? `Edit ${entryNoun(editing.kind)}` : `New ${entryNoun(editing.kind)}`}</h2>
        <label class="composer-title-field"><span>Title</span><input bind:value={editing.title} placeholder={`Untitled ${entryNoun(editing.kind)}`} required /></label>
        <section class="composer-logo-picker" aria-label="Item logo">
          {@render itemLogo(editing, true)}
          <div class="composer-logo-copy">
            <strong>Item logo</strong>
            <p>{editing.logo ? (editing.logoMode === 'custom' ? 'Custom image' : 'Website logo') : 'Use a website logo or upload your own.'}</p>
            <div class="composer-logo-actions">
              <label class="text-action logo-upload">
                Upload
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onclick={() => nativeDialogOpen = true} onchange={handleLogoUpload} />
              </label>
              {#if editing.url}<button type="button" class="text-action" disabled={logoFetching} onclick={fetchLogoForEditing}>{logoFetching ? 'Fetching…' : 'Fetch logo'}</button>{/if}
              {#if editing.logo}<button type="button" class="text-action" onclick={removeLogo}>Remove</button>{/if}
            </div>
          </div>
        </section>
        {#if editing.kind === 'login'}
          <section class="composer-card" aria-label="Login credentials">
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">♙</span><span class="composer-row-content"><strong>Email or username</strong><input value={loginIdentifier} oninput={(event) => setLoginIdentifier(event.currentTarget.value)} autocomplete="username" list="saved-email-suggestions" placeholder="Enter email or username" /></span></label>
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">⚿</span><span class="composer-row-content"><strong>Password</strong><span class="composer-password-control"><input bind:value={editing.password} type={editPasswordVisible ? 'text' : 'password'} autocomplete="new-password" placeholder="Enter password" /><button type="button" class="composer-round-action" aria-label="Generate password" title="Generate password" onclick={generateIntoEntry}>⟳</button><button type="button" class="composer-inline-action" onclick={() => editPasswordVisible = !editPasswordVisible}>{editPasswordVisible ? 'Hide' : 'Show'}</button></span></span></label>
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">◷</span><span class="composer-row-content"><strong>2FA secret key (TOTP)</strong><span class="composer-totp-control"><input bind:this={totpInput} bind:value={editing.totpSecret} autocomplete="off" placeholder="Add 2FA secret key" /><button type="button" class="composer-round-action" aria-label="Scan 2FA QR code from screen" title="Scan 2FA QR code from screen" aria-busy={qrScanning} disabled={qrScanning} onclick={scanTotpFromScreen}><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.15"></circle><path d="M10.05 10.05 13.6 13.6"></path></svg></button></span><small>Codes are generated locally from this key.</small></span></label>
          </section>
          <section class="composer-card">
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">◎</span><span class="composer-row-content"><strong>Website</strong><input bind:value={editing.url} placeholder="https://" autocomplete="url" /></span></label>
          </section>
          <section class="composer-card composer-note-card">
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">▱</span><span class="composer-row-content"><strong>Note</strong><textarea bind:value={editing.notes} rows="2" placeholder="Add note"></textarea></span></label>
          </section>
        {:else if editing.kind === 'creditCard'}
          <section class="composer-card" aria-label="Card details">
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">▤</span><span class="composer-row-content"><strong>Name on card</strong><input bind:value={editing.cardHolder} autocomplete="off" spellcheck="false" placeholder="Name as shown on card" /></span></label>
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">#</span><span class="composer-row-content"><strong>Card number</strong><input bind:value={editing.cardNumber} autocomplete="off" inputmode="numeric" spellcheck="false" placeholder="0000 0000 0000 0000" /></span></label>
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">◷</span><span class="composer-row-content"><strong>Expiration date</strong><input bind:value={editing.cardExpiry} autocomplete="off" inputmode="numeric" spellcheck="false" placeholder="MM/YY" /></span></label>
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">✳</span><span class="composer-row-content"><strong>Security code</strong><input bind:value={editing.cardCvv} autocomplete="off" inputmode="numeric" spellcheck="false" placeholder="CVV" /></span></label>
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">⌗</span><span class="composer-row-content"><strong>PIN</strong><input bind:value={editing.cardPin} autocomplete="off" inputmode="numeric" spellcheck="false" placeholder="PIN" /></span></label>
          </section>
          <section class="composer-card composer-note-card">
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">▱</span><span class="composer-row-content"><strong>Note</strong><textarea bind:value={editing.notes} rows="2" placeholder="Add note"></textarea></span></label>
          </section>
        {:else if editing.kind === 'note'}
          <section class="composer-card composer-note-card composer-note-primary" aria-label="Secure note">
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">▱</span><span class="composer-row-content"><strong>Note</strong><textarea bind:value={editing.notes} rows="8" placeholder="Write your secure note…"></textarea></span></label>
          </section>
        {:else if editing.kind === 'alias'}
          <section class="composer-card" aria-label="Email alias">
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">@</span><span class="composer-row-content"><strong>Email address</strong><input bind:value={editing.email} autocomplete="off" list="saved-email-suggestions" placeholder="name@example.com" /></span></label>
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">◎</span><span class="composer-row-content"><strong>Website</strong><input bind:value={editing.url} placeholder="https://" /></span></label>
          </section>
          <section class="composer-card composer-note-card">
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">▱</span><span class="composer-row-content"><strong>Note</strong><textarea bind:value={editing.notes} rows="2" placeholder="Add note"></textarea></span></label>
          </section>
        {:else}
          <p class="composer-hint">Imported fields are preserved in the notes below.</p>
          <section class="composer-card composer-note-card composer-note-primary">
            <label class="composer-row"><span class="composer-row-icon" aria-hidden="true">▱</span><span class="composer-row-content"><strong>Note</strong><textarea bind:value={editing.notes} rows="8" placeholder="Add any helpful details…"></textarea></span></label>
          </section>
        {/if}
        <button type="button" class="composer-add-more" aria-expanded={showMoreEntryFields} onclick={() => showMoreEntryFields = !showMoreEntryFields}>{showMoreEntryFields ? '− Show less' : '+ Add more'}</button>
        {#if showMoreEntryFields}
          <section class="composer-more-fields">
            <label>Item type<select value={editing.kind} onchange={(event) => setEntryKind(event.currentTarget.value)}><option value="login">Login</option><option value="note">Secure note</option><option value="creditCard">Credit card</option>{#if editing.kind === 'alias'}<option value="alias">Email alias</option>{/if}{#if editing.kind === 'identity'}<option value="identity">Identity</option>{/if}<option value="custom">Custom item</option></select></label>
            <label class="favorite-check"><input type="checkbox" bind:checked={editing.favorite} /> Add to favorites</label>
            {#if editing.sourceVault}<label>Source vault<input bind:value={editing.sourceVault} /></label>{/if}
          </section>
        {/if}
        {#if error}<p class="error-message">{error}</p>{/if}
      </form>
    </div>
  </div>
{/if}

{#if importPreview}
  <div class="modal-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget && !importBusy) importPreview = null; }} in:fade={{ duration: reducedMotion ? 0 : motion.fast }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
    <div class="modal import-modal" role="dialog" aria-modal="true" aria-labelledby="import-modal-title" tabindex="-1" use:dialogAction={() => { if (!importBusy) importPreview = null; }} in:fly={{ y: reducedMotion ? 0 : 18, duration: reducedMotion ? 0 : motion.slow, easing: easeSpring }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
      <header class="modal-header"><div><span class="eyebrow">LOCAL CSV IMPORT</span><h2 id="import-modal-title">Review your import</h2></div><button class="icon-button" aria-label="Close" disabled={importBusy} onclick={() => importPreview = null}>×</button></header>
      <div class="import-summary"><span class="import-summary-icon">↥</span><div><strong>{importPreview.entries.length} {importPreview.entries.length === 1 ? 'item found' : 'items found'}</strong><p>These entries will be encrypted in your local vault.</p></div></div>
      <div class="preview-list">
        {#each importPreview.entries.slice(0, 8) as entry}
          <div class="preview-entry">{@render itemLogo(entry)}<div><strong>{entry.title}</strong><small>{entry.username || entry.email || entry.url || itemKindLabel(entry.kind)}</small></div><span class="preview-fields">{importPreview.duplicateIds.includes(entry.id) ? 'Possible duplicate' : [entry.email && 'email', entry.password && 'password', entry.notes && 'notes', entry.totpSecret && '2FA'].filter(Boolean).join(' · ')}</span></div>
        {/each}
        {#if importPreview.entries.length > 8}<p class="more-items">and {importPreview.entries.length - 8} more…</p>{/if}
      </div>
      {#if importPreview.skipped}<p class="import-warning">{importPreview.skipped} empty or unreadable rows will be skipped.</p>{/if}
      {#if importPreview.duplicateIds.length}<p class="import-warning">{importPreview.duplicateIds.length} possible duplicate {importPreview.duplicateIds.length === 1 ? 'item' : 'items'} found. You can refresh matching items with the newly imported fields.</p>{/if}
      {#each importPreview.warnings as warning}<p class="import-warning">{warning}</p>{/each}
      <p class="privacy-note"><span>✓</span> The CSV is processed on this device and is not retained.</p>
      <footer class="modal-footer"><button class="secondary-button" disabled={importBusy} onclick={() => importPreview = null}>Cancel</button>{#if importPreview.duplicateIds.length}<button class="secondary-button" disabled={importBusy} onclick={() => confirmImport('skip')}>{importBusy ? 'Importing…' : 'Skip duplicates'}</button>{#if importPreview.duplicateMatches.length}<button class="secondary-button" disabled={importBusy} onclick={() => confirmImport('update')}>{importBusy ? 'Importing…' : 'Update matches'}</button>{/if}{/if}<button class="primary-button" disabled={importBusy || importPreview.entries.length === 0} onclick={() => confirmImport('all')}>{importBusy ? 'Importing…' : importPreview.duplicateIds.length ? 'Import all' : 'Import items'} <span>↗</span></button></footer>
    </div>
  </div>
{/if}

{#if restoreOpen}
  <div class="modal-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget && !restoreBusy) closeRestore(); }} in:fade={{ duration: reducedMotion ? 0 : motion.fast }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="restore-title" tabindex="-1" use:dialogAction={() => { if (!restoreBusy) closeRestore(); }} in:fly={{ y: reducedMotion ? 0 : 18, duration: reducedMotion ? 0 : motion.slow, easing: easeSpring }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
      <header class="modal-header"><div><span class="eyebrow">RESTORE BACKUP</span><h2 id="restore-title">Restore an encrypted backup</h2><p class="editor-subtitle">Restoring replaces this device’s current vault.</p></div><button class="icon-button" aria-label="Close" disabled={restoreBusy} onclick={closeRestore}>×</button></header>
      <form onsubmit={confirmRestore} class="editor-form">
        <label>Backup master password<input type="password" bind:value={restorePassword} autocomplete="current-password" required /></label>
        <p class="field-hint">Use the master password that was active when this backup was created.</p>
        {#if restoreError}<p class="error-message">{restoreError}</p>{/if}
        <footer class="modal-footer"><button type="button" class="secondary-button" disabled={restoreBusy} onclick={closeRestore}>Cancel</button><button class="primary-button" type="submit" disabled={restoreBusy || !restorePassword}>{restoreBusy ? 'Restoring…' : 'Choose backup and restore'} <span aria-hidden="true">↥</span></button></footer>
      </form>
    </div>
  </div>
{/if}

{#if commandOpen}
  <div class="command-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) closeCommandPalette(); }} in:fade={{ duration: reducedMotion ? 0 : motion.fast }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
    <div class="command-palette" role="dialog" aria-modal="true" aria-label="Command palette" tabindex="-1" use:dialogAction={closeCommandPalette} in:fly={{ y: reducedMotion ? 0 : -10, duration: reducedMotion ? 0 : motion.slow, easing: easeSpring }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
      <div class="command-search">
        <span class="command-search-icon" aria-hidden="true">⌕</span>
        <input bind:this={commandInput} bind:value={commandQuery} oninput={() => commandIndex = 0} onkeydown={handleCommandKeydown} placeholder="Search items or run a command…" aria-label="Command palette search" autocomplete="off" spellcheck="false" />
        <kbd>Esc</kbd>
      </div>
      <div class="command-list" role="listbox" aria-label="Commands" bind:this={commandList}>
        {#each commandResults as command, index (command.id)}
          <button type="button" class="command-item" class:active={index === commandIndex} role="option" aria-selected={index === commandIndex} onmouseenter={() => commandIndex = index} onclick={() => runPaletteCommand(command)}>
            <span class="command-icon" aria-hidden="true">{#if command.icon === 'lock'}{@render lockIcon(15)}{:else}{command.icon}{/if}</span>
            <span class="command-copy"><strong>{command.label}</strong><small>{command.hint}</small></span>
            {#if index === commandIndex}<span class="command-enter" aria-hidden="true">↵</span>{/if}
          </button>
        {:else}
          <div class="command-empty">No matches. Try another search.</div>
        {/each}
      </div>
      <footer class="command-footer"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>↵</kbd> run</span><span><kbd>Ctrl</kbd><kbd>K</kbd> toggle</span></footer>
    </div>
  </div>
{/if}

{#if themeEditorOpen}
  <div class="modal-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) closeThemeEditor(); }} in:fade={{ duration: reducedMotion ? 0 : motion.fast }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
    <div class="modal theme-editor-modal" role="dialog" aria-modal="true" aria-labelledby="theme-editor-title" tabindex="-1" use:dialogAction={closeThemeEditor} in:fly={{ y: reducedMotion ? 0 : 18, duration: reducedMotion ? 0 : motion.slow, easing: easeSpring }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
      <header class="modal-header">
        <div><span class="eyebrow">APPEARANCE</span><h2 id="theme-editor-title">{themeDraftExists ? 'Edit theme' : 'New theme'}</h2><p class="editor-subtitle">Colors stay on this device and never affect vault encryption.</p></div>
        <button class="icon-button" aria-label="Close" onclick={closeThemeEditor}>×</button>
      </header>
      <div class="theme-editor-body">
        <div class="theme-editor-form">
          <label class="theme-name-field">Theme name<input bind:value={themeDraft.name} maxlength="40" placeholder="My theme" data-autofocus /></label>
          <fieldset class="theme-base-choice">
            <legend>Base</legend>
            <label><input type="radio" bind:group={themeDraft.base} value="light" /> Light</label>
            <label><input type="radio" bind:group={themeDraft.base} value="dark" /> Dark</label>
          </fieldset>
          <div class="theme-color-grid">
            {#each CUSTOM_THEME_COLOR_FIELDS as field (field.key)}
              <label class="theme-color-field">
                <span>{field.label}</span>
                <span class="theme-color-input">
                  <input type="color" bind:value={themeDraft.colors[field.key]} />
                  <code>{themeDraft.colors[field.key]}</code>
                </span>
              </label>
            {/each}
          </div>
          <button type="button" class="secondary-button theme-reset" onclick={resetThemeDraftColors}>Reset to base colors</button>
          {#if themeEditorError}<p class="error-message">{themeEditorError}</p>{/if}
        </div>
        <div class="theme-editor-preview" aria-hidden="true" style={`--preview-bg:${themeDraft.colors.appBackground}; --preview-surface:${themeDraft.colors.surface}; --preview-soft:${themeDraft.colors.surfaceSoft}; --preview-line:${themeDraft.colors.line}; --preview-text:${themeDraft.colors.textPrimary}; --preview-muted:${themeDraft.colors.textSecondary}; --preview-accent:${themeDraft.colors.accent}; --preview-sidebar:${themeDraft.colors.sidebarBackground}; --preview-sidebar-text:${themeDraft.colors.sidebarText};`}>
          <aside><strong>pv</strong><i></i><i></i><i></i></aside>
          <div class="preview-list"><strong>Vault</strong><i></i><i></i><i></i></div>
          <div class="preview-detail"><strong>Preview</strong><span></span><span></span><span></span><button type="button" tabindex="-1">Save</button></div>
        </div>
      </div>
      <footer class="modal-footer">
        {#if themeDraftExists}
          <button type="button" class="secondary-button danger-hover" onclick={deleteThemeDraft}>Delete</button>
          <button type="button" class="secondary-button" onclick={duplicateThemeDraft}>Duplicate</button>
        {/if}
        <button type="button" class="secondary-button" onclick={closeThemeEditor}>Cancel</button>
        <button type="button" class="primary-button" onclick={saveThemeDraft}>Save theme <span>↗</span></button>
      </footer>
    </div>
  </div>
{/if}

{#if appDialog}
  <div class="dialog-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) closeAppDialog(); }} in:fade={{ duration: reducedMotion ? 0 : motion.fast }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
    <div class="app-dialog" role="alertdialog" aria-modal="true" aria-labelledby="app-dialog-title" aria-describedby="app-dialog-message" tabindex="-1" use:dialogAction={closeAppDialog} in:fly={{ y: reducedMotion ? 0 : 14, duration: reducedMotion ? 0 : motion.slow, easing: easeSpring }} out:fade={{ duration: reducedMotion ? 0 : motion.fast }}>
      <span class="dialog-icon" class:error={appDialog.kind === 'error'} class:confirm={appDialog.kind === 'confirm'} class:success={appDialog.kind === 'success'} aria-hidden="true">
        {#if appDialog.kind === 'success'}✓{:else if appDialog.kind === 'error'}!{:else if appDialog.kind === 'confirm'}?{:else}i{/if}
      </span>
      <div class="dialog-copy">
        <h2 id="app-dialog-title">{appDialog.title}</h2>
        <p id="app-dialog-message">{appDialog.message}</p>
      </div>
      <div class="dialog-actions">
        {#if appDialog.cancelLabel}<button type="button" class="secondary-button" data-autofocus={appDialog.kind === 'confirm' ? '' : undefined} onclick={closeAppDialog}>{appDialog.cancelLabel}</button>{/if}
        <button type="button" class="primary-button" class:danger={appDialog.kind === 'confirm'} data-autofocus={appDialog.kind !== 'confirm' ? '' : undefined} onclick={confirmAppDialog}>{appDialog.confirmLabel}</button>
      </div>
    </div>
  </div>
{/if}

</div>

<svelte:head><meta name="description" content="A local-first encrypted password manager" /></svelte:head>
