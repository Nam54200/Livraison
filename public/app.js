const STATUS_LABELS = {
    a_faire: "À faire",
    en_cours: "En cours",
    termine: "Terminé"
};

const STATUS_BADGES = {
    a_faire: "",
    en_cours: "progress",
    termine: "done"
};

const PERIOD_LABELS = {
    matin: "Matin",
    apres_midi: "Après-midi"
};

const POLL_DELAY = 1800;
const DEFAULT_PERIOD = "matin";
const THEME_STORAGE_KEY = "livreur-theme";
const ACCESS_STORAGE_KEY = "livreur-access-code";
const MOBILE_APP_VERSION = "20260601-1";

const state = {
    tasks: [],
    filter: "all",
    periodFilter: DEFAULT_PERIOD,
    firstMobileLoad: true,
    seenIds: new Set(),
    toastTimer: null,
    mobileBusy: false,
    mobileSignature: "",
    serviceWorkerRegistration: null
};

function qs(selector, root = document) {
    return root.querySelector(selector);
}

function qsa(selector, root = document) {
    return Array.from(root.querySelectorAll(selector));
}

function getStoredTheme() {
    try {
        return window.localStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
    } catch {
        return "light";
    }
}

function storeTheme(theme) {
    try {
        window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
        // The browser may block local storage.
    }
}

function getAccessCode() {
    try {
        return window.localStorage.getItem(ACCESS_STORAGE_KEY) || "";
    } catch {
        return "";
    }
}

function storeAccessCode(code) {
    try {
        if (code) {
            window.localStorage.setItem(ACCESS_STORAGE_KEY, code);
        } else {
            window.localStorage.removeItem(ACCESS_STORAGE_KEY);
        }
    } catch {
        // The browser may block local storage.
    }
}

function askAccessCode() {
    const code = window.prompt("Code d'acces de l'application");
    const cleanCode = String(code || "").trim();
    storeAccessCode(cleanCode);
    return cleanCode;
}

function applyTheme(theme) {
    const nextTheme = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = nextTheme;

    const themeColor = qs('meta[name="theme-color"]');
    if (themeColor) {
        themeColor.setAttribute("content", nextTheme === "dark" ? "#101513" : "#27533f");
    }

    qsa("[data-theme-toggle]").forEach(button => {
        const icon = qs("span", button);
        const isDark = nextTheme === "dark";
        button.setAttribute("aria-label", isDark ? "Activer le mode clair" : "Activer le mode sombre");
        button.setAttribute("title", isDark ? "Mode clair" : "Mode sombre");
        if (icon) {
            icon.textContent = isDark ? "☀" : "☾";
        }
    });
}

function initTheme() {
    applyTheme(getStoredTheme());

    qsa("[data-theme-toggle]").forEach(button => {
        button.addEventListener("click", () => {
            const currentTheme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
            const nextTheme = currentTheme === "dark" ? "light" : "dark";
            storeTheme(nextTheme);
            applyTheme(nextTheme);
        });
    });
}

function isLocalhost() {
    return ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
}

function canUseServiceWorker() {
    return "serviceWorker" in navigator && (window.isSecureContext || isLocalhost());
}

async function registerMobileAppWorker() {
    if (!canUseServiceWorker()) {
        return null;
    }

    try {
        const registration = await navigator.serviceWorker.register(`/service-worker.js?v=${MOBILE_APP_VERSION}`, {
            scope: "/"
        });
        state.serviceWorkerRegistration = registration;
        return registration;
    } catch {
        state.serviceWorkerRegistration = null;
        return null;
    }
}

async function getNotificationRegistration() {
    if (state.serviceWorkerRegistration) {
        return state.serviceWorkerRegistration;
    }

    const registered = await registerMobileAppWorker();
    if (registered) {
        return registered;
    }

    if ("serviceWorker" in navigator) {
        try {
            return await navigator.serviceWorker.ready;
        } catch {
            return null;
        }
    }

    return null;
}

async function showMobileNotification(title, options) {
    if (!("Notification" in window) || Notification.permission !== "granted") {
        return false;
    }

    const registration = await getNotificationRegistration();
    if (registration && "showNotification" in registration) {
        await registration.showNotification(title, options);
        return true;
    }

    new Notification(title, options);
    return true;
}

function formatDate(value) {
    if (!value) {
        return "";
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return "";
    }

    return new Intl.DateTimeFormat("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit"
    }).format(date);
}

async function api(path, options = {}, retryAccess = true) {
    const accessCode = getAccessCode();
    const { headers, ...requestOptions } = options;
    const response = await fetch(path, {
        ...requestOptions,
        headers: {
            "Content-Type": "application/json",
            ...(accessCode ? { "X-App-Code": accessCode } : {}),
            ...(headers || {})
        }
    });

    if (!response.ok) {
        let message = "Une erreur est survenue.";
        try {
            const error = await response.json();
            if (error && error.error) {
                message = error.error;
            }
        } catch {
            message = response.statusText || message;
        }

        if (response.status === 401 && retryAccess) {
            storeAccessCode("");
            const nextCode = askAccessCode();
            if (nextCode) {
                return api(path, options, false);
            }
        }

        throw new Error(message);
    }

    if (response.status === 204) {
        return null;
    }

    return response.json();
}

function getCourses() {
    return api("/api/courses").then(courses => {
        if (Array.isArray(courses)) {
            return courses.map(normalizeTask);
        }

        if (courses && typeof courses === "object") {
            return [normalizeTask(courses)];
        }

        return [];
    });
}

function createCourse(payload) {
    return api("/api/courses", {
        method: "POST",
        body: JSON.stringify(payload)
    });
}

function updateCourseDetails(id, payload) {
    return api(`/api/courses/${encodeURIComponent(id)}/details`, {
        method: "POST",
        body: JSON.stringify(payload)
    });
}

function setCourseStatus(id, status) {
    return api(`/api/courses/${encodeURIComponent(id)}/status`, {
        method: "POST",
        body: JSON.stringify({ status })
    });
}

function setCoursePeriod(id, period) {
    return api(`/api/courses/${encodeURIComponent(id)}/period`, {
        method: "POST",
        body: JSON.stringify({ period })
    });
}

function deleteCourse(id) {
    return api(`/api/courses/${encodeURIComponent(id)}`, {
        method: "DELETE"
    });
}

function makeBadge(label, variant = "") {
    const badge = document.createElement("span");
    badge.className = `badge ${variant}`.trim();
    badge.textContent = label;
    return badge;
}

function getTaskPeriod(task) {
    return task && task.period === "apres_midi" ? "apres_midi" : DEFAULT_PERIOD;
}

function normalizeTask(task) {
    return {
        ...task,
        period: getTaskPeriod(task)
    };
}

function getSelectedPeriod() {
    const selected = qs('input[name="period"]:checked');
    if (selected && PERIOD_LABELS[selected.value]) {
        return selected.value;
    }

    const hidden = qs("#period-value");
    if (hidden && PERIOD_LABELS[hidden.value]) {
        return hidden.value;
    }

    return state.periodFilter;
}

function syncPeriodControls() {
    qsa("[data-period-filter]").forEach(button => {
        button.classList.toggle("active", button.dataset.periodFilter === state.periodFilter);
    });

    const input = qs(`input[name="period"][value="${state.periodFilter}"]`);
    if (input) {
        input.checked = true;
    }

    const hidden = qs("#period-value");
    if (hidden) {
        hidden.value = state.periodFilter;
    }
}

function setPeriodFilter(period) {
    if (!PERIOD_LABELS[period]) {
        return;
    }

    state.periodFilter = period;
    syncPeriodControls();

    if (document.body.dataset.view === "desktop") {
        renderDesktop(state.tasks);
    }

    if (document.body.dataset.view === "mobile") {
        renderMobile();
    }
}

function activePeriodTasks(tasks) {
    return tasks.filter(task => getTaskPeriod(task) === state.periodFilter);
}

function getOtherPeriod(task) {
    return getTaskPeriod(task) === "matin" ? "apres_midi" : "matin";
}

function getMovePeriodLabel(task) {
    return getOtherPeriod(task) === "apres_midi" ? "Déplacer après-midi" : "Remettre matin";
}

function confirmTaskAction(task, action) {
    const title = task && task.title ? `\n\n${task.title}` : "";
    const messages = {
        delete: `Supprimer cette course ?${title}`,
        move_matin: `Remettre cette course le matin ?${title}`,
        move_apres_midi: `Déplacer cette course à l'après-midi ?${title}`,
        status_a_faire: `Remettre cette course à faire ?${title}`,
        status_en_cours: `Passer cette course en cours ?${title}`,
        status_termine: `Marquer cette course comme terminée ?${title}`
    };

    return window.confirm(messages[action] || `Confirmer cette action ?${title}`);
}

function confirmMoveTask(task) {
    const nextPeriod = getOtherPeriod(task);
    return confirmTaskAction(task, `move_${nextPeriod}`);
}

function confirmStatusTask(task, status) {
    return confirmTaskAction(task, `status_${status}`);
}

function closeEditDialog() {
    const modal = qs(".modal-backdrop");
    if (modal) {
        modal.remove();
    }
}

function openEditDialog(task, onSaved) {
    closeEditDialog();

    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";

    const dialog = document.createElement("form");
    dialog.className = "edit-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "edit-dialog-title");

    const heading = document.createElement("h2");
    heading.id = "edit-dialog-title";
    heading.textContent = "Modifier la course";
    dialog.append(heading);

    const titleLabel = document.createElement("label");
    titleLabel.className = "field";
    const titleText = document.createElement("span");
    titleText.textContent = "Titre";
    const titleInput = document.createElement("input");
    titleInput.value = task.title || "";
    titleInput.maxLength = 80;
    titleInput.required = true;
    titleLabel.append(titleText, titleInput);
    dialog.append(titleLabel);

    const remarkLabel = document.createElement("label");
    remarkLabel.className = "field";
    const remarkText = document.createElement("span");
    remarkText.textContent = "Remarque";
    const remarkInput = document.createElement("textarea");
    remarkInput.value = task.remark || "";
    remarkInput.maxLength = 320;
    remarkInput.rows = 5;
    remarkLabel.append(remarkText, remarkInput);
    dialog.append(remarkLabel);

    const message = document.createElement("p");
    message.className = "form-message";
    message.setAttribute("role", "status");
    dialog.append(message);

    const actions = document.createElement("div");
    actions.className = "dialog-actions";

    const cancel = document.createElement("button");
    cancel.className = "task-action secondary";
    cancel.type = "button";
    cancel.textContent = "Annuler";
    cancel.addEventListener("click", closeEditDialog);

    const save = document.createElement("button");
    save.className = "task-action primary";
    save.type = "submit";
    save.textContent = "Enregistrer";

    actions.append(cancel, save);
    dialog.append(actions);
    backdrop.append(dialog);
    document.body.append(backdrop);

    backdrop.addEventListener("click", event => {
        if (event.target === backdrop) {
            closeEditDialog();
        }
    });

    dialog.addEventListener("submit", async event => {
        event.preventDefault();
        const title = titleInput.value.trim();
        const remark = remarkInput.value.trim();

        if (!title) {
            message.textContent = "Le titre est obligatoire.";
            titleInput.focus();
            return;
        }

        save.disabled = true;
        message.textContent = "";

        try {
            await updateCourseDetails(task.id, { title, remark });
            closeEditDialog();
            await onSaved();
        } catch (error) {
            message.textContent = error.message;
            save.disabled = false;
        }
    });

    titleInput.focus();
    titleInput.select();
}

function buildTaskMeta(task) {
    const parts = [`Créée ${formatDate(task.createdAt)}`];
    if (task.startedAt) {
        parts.push(`en cours ${formatDate(task.startedAt)}`);
    }
    if (task.completedAt) {
        parts.push(`terminée ${formatDate(task.completedAt)}`);
    }
    return parts.join(" · ");
}

function sortByPriority(tasks) {
    return [...tasks].sort((first, second) => {
        if (first.urgent !== second.urgent) {
            return first.urgent ? -1 : 1;
        }

        const firstDate = new Date(first.createdAt || 0).getTime();
        const secondDate = new Date(second.createdAt || 0).getTime();
        return secondDate - firstDate;
    });
}

function showToast(message) {
    const toast = qs("#toast");
    if (!toast) {
        return;
    }

    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
        toast.classList.remove("show");
    }, 3200);
}

function coursesSignature(tasks) {
    return tasks.map(task => [
        task.id,
        task.title,
        task.remark,
        task.urgent,
        getTaskPeriod(task),
        task.status,
        task.updatedAt,
        task.startedAt,
        task.completedAt
    ].join(":")).join("|");
}

function renderDesktopTask(task) {
    const card = document.createElement("article");
    card.className = `task-card${task.urgent ? " is-urgent" : ""}`;
    card.dataset.status = task.status;

    const top = document.createElement("div");
    top.className = "task-top";

    const title = document.createElement("h3");
    title.textContent = task.title;
    top.append(title);

    const badges = document.createElement("div");
    badges.className = "badge-row";
    badges.append(makeBadge(PERIOD_LABELS[getTaskPeriod(task)], "period"));
    badges.append(makeBadge(STATUS_LABELS[task.status] || task.status, STATUS_BADGES[task.status]));
    if (task.urgent) {
        badges.append(makeBadge("Urgent", "urgent"));
    }
    top.append(badges);
    card.append(top);

    if (task.remark) {
        const remark = document.createElement("p");
        remark.className = "task-remark";
        remark.textContent = task.remark;
        card.append(remark);
    }

    const foot = document.createElement("div");
    foot.className = "task-foot";

    const meta = document.createElement("span");
    meta.className = "task-meta";
    meta.textContent = buildTaskMeta(task);
    foot.append(meta);

    const actions = document.createElement("div");
    actions.className = "desktop-task-actions";

    const edit = document.createElement("button");
    edit.className = "copy-button";
    edit.type = "button";
    edit.textContent = "Modifier";
    edit.addEventListener("click", () => {
        openEditDialog(task, refreshDesktop);
    });
    actions.append(edit);

    if (task.status !== "termine") {
        const move = document.createElement("button");
        move.className = "copy-button move-button";
        move.type = "button";
        move.textContent = getMovePeriodLabel(task);
        move.addEventListener("click", async () => {
            if (!confirmMoveTask(task)) {
                return;
            }
            move.disabled = true;
            await setCoursePeriod(task.id, getOtherPeriod(task));
            await refreshDesktop();
        });
        actions.append(move);
    }

    const remove = document.createElement("button");
    remove.className = "danger-button";
    remove.type = "button";
    remove.textContent = "Supprimer";
    remove.addEventListener("click", async () => {
        if (!confirmTaskAction(task, "delete")) {
            return;
        }
        await deleteCourse(task.id);
        await refreshDesktop();
    });
    actions.append(remove);
    foot.append(actions);

    card.append(foot);
    return card;
}

function renderDesktop(tasks) {
    const visibleTasks = activePeriodTasks(tasks);
    const groups = {
        a_faire: [],
        en_cours: [],
        termine: []
    };

    for (const task of visibleTasks) {
        if (!groups[task.status]) {
            groups.a_faire.push(task);
        } else {
            groups[task.status].push(task);
        }
    }

    for (const status of Object.keys(groups)) {
        const list = qs(`#desktop-${status}`);
        const count = qs(`#count-${status}`);
        const sortedTasks = sortByPriority(groups[status]);
        list.innerHTML = "";
        count.textContent = sortedTasks.length;

        if (sortedTasks.length === 0) {
            const empty = document.createElement("div");
            empty.className = "empty-state";
            empty.textContent = "Aucune course";
            list.append(empty);
        } else {
            sortedTasks.forEach(task => list.append(renderDesktopTask(task)));
        }
    }

    qs("#metric-todo").textContent = groups.a_faire.length;
    qs("#metric-progress").textContent = groups.en_cours.length;
    qs("#metric-done").textContent = groups.termine.length;
    qs("#metric-urgent").textContent = visibleTasks.filter(task => task.urgent && task.status !== "termine").length;
}

async function refreshDesktop() {
    state.tasks = await getCourses();
    renderDesktop(state.tasks);
}

async function renderPhoneLinks() {
    const box = qs("#phone-links");
    if (!box) {
        return;
    }

    box.innerHTML = "";

    try {
        const info = await api("/api/info");
        const urls = info.phoneUrls && info.phoneUrls.length
            ? info.phoneUrls
            : [`${window.location.origin}/telephone`];

        urls.forEach((url, index) => {
            const row = document.createElement("div");
            row.className = "phone-link-row";

            const link = document.createElement("a");
            link.href = url;
            link.textContent = url;
            link.target = "_blank";
            row.append(link);

            const copy = document.createElement("button");
            copy.className = "copy-button";
            copy.type = "button";
            copy.textContent = "Copier";
            copy.addEventListener("click", async () => {
                await navigator.clipboard.writeText(url);
                copy.textContent = "Copié";
                window.setTimeout(() => {
                    copy.textContent = "Copier";
                }, 1400);
            });
            row.append(copy);

            if (index === 0) {
                row.dataset.primary = "true";
            }

            box.append(row);
        });
    } catch {
        const empty = document.createElement("p");
        empty.className = "task-meta";
        empty.textContent = `${window.location.origin}/telephone`;
        box.append(empty);
    }
}

function initDesktop() {
    const form = qs("#course-form");
    const message = qs("#form-message");

    form.addEventListener("submit", async event => {
        event.preventDefault();
        message.textContent = "";

        const title = qs("#title").value.trim();
        const remark = qs("#remark").value.trim();
        const urgent = qs("#urgent").checked;
        const period = getSelectedPeriod();
        setPeriodFilter(period);

        try {
            await createCourse({ title, remark, urgent, period });
            form.reset();
            setPeriodFilter(period);
            message.textContent = "Course envoyée.";
            await refreshDesktop();
            window.setTimeout(() => {
                message.textContent = "";
            }, 1800);
        } catch (error) {
            message.textContent = error.message;
        }
    });

    qsa("[data-period-filter]").forEach(button => {
        button.addEventListener("click", () => {
            setPeriodFilter(button.dataset.periodFilter);
        });
    });

    qsa('input[name="period"]').forEach(input => {
        input.addEventListener("change", () => {
            setPeriodFilter(input.value);
        });
    });

    syncPeriodControls();
    renderPhoneLinks();
    refreshDesktop();
    window.setInterval(refreshDesktop, POLL_DELAY);
}

function nextMobileAction(task) {
    if (task.status === "a_faire") {
        return { label: "Passer en cours", status: "en_cours", variant: "primary" };
    }
    if (task.status === "en_cours") {
        return { label: "Terminer", status: "termine", variant: "primary" };
    }
    return { label: "Reprendre", status: "en_cours", variant: "secondary" };
}

function renderMobileTask(task) {
    const card = document.createElement("article");
    card.className = `mobile-task${task.urgent ? " is-urgent" : ""}`;
    card.dataset.status = task.status;

    const head = document.createElement("div");
    head.className = "mobile-task-head";

    const title = document.createElement("h3");
    title.textContent = task.title;
    head.append(title);

    const badge = makeBadge(STATUS_LABELS[task.status] || task.status, STATUS_BADGES[task.status]);
    head.append(badge);
    card.append(head);

    card.append(makeBadge(PERIOD_LABELS[getTaskPeriod(task)], "period"));

    if (task.urgent) {
        card.append(makeBadge("Urgent", "urgent"));
    }

    if (task.remark) {
        const remark = document.createElement("p");
        remark.className = "task-remark";
        remark.textContent = task.remark;
        card.append(remark);
    }

    const meta = document.createElement("span");
    meta.className = "task-meta";
    meta.textContent = buildTaskMeta(task);
    card.append(meta);

    const actions = document.createElement("div");
    actions.className = "mobile-actions";

    const action = nextMobileAction(task);
    const button = document.createElement("button");
    button.className = `task-action ${action.variant}`;
    button.type = "button";
    button.textContent = action.label;
    button.addEventListener("click", async () => {
        if (!confirmStatusTask(task, action.status)) {
            return;
        }
        button.disabled = true;
        await changeMobileStatus(task.id, action.status);
    });
    actions.append(button);

    const edit = document.createElement("button");
    edit.className = "task-action secondary";
    edit.type = "button";
    edit.textContent = "Modifier";
    edit.addEventListener("click", () => {
        openEditDialog(task, refreshMobile);
    });
    actions.append(edit);

    if (task.status === "en_cours") {
        const back = document.createElement("button");
        back.className = "task-action secondary";
        back.type = "button";
        back.textContent = "Remettre à faire";
        back.addEventListener("click", async () => {
            if (!confirmStatusTask(task, "a_faire")) {
                return;
            }
            back.disabled = true;
            await changeMobileStatus(task.id, "a_faire");
        });
        actions.append(back);
    }

    if (task.status !== "termine") {
        const move = document.createElement("button");
        move.className = "task-action secondary";
        move.type = "button";
        move.textContent = getMovePeriodLabel(task);
        move.addEventListener("click", async () => {
            if (!confirmMoveTask(task)) {
                return;
            }
            move.disabled = true;
            await changeMobilePeriod(task.id, getOtherPeriod(task));
        });
        actions.append(move);
    }

    card.append(actions);
    return card;
}

function filteredMobileTasks() {
    const periodTasks = activePeriodTasks(state.tasks);
    if (state.filter === "all") {
        return sortByPriority(periodTasks);
    }
    return sortByPriority(periodTasks.filter(task => task.status === state.filter));
}

function renderMobile() {
    const list = qs("#mobile-list");
    const tasks = filteredMobileTasks();
    list.innerHTML = "";

    if (tasks.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "Aucune course dans cette liste";
        list.append(empty);
        return;
    }

    tasks.forEach(task => list.append(renderMobileTask(task)));
}

async function notifyNewCourses(newCourses) {
    if (newCourses.length === 0) {
        return;
    }

    const first = newCourses[0];
    const label = newCourses.length === 1
        ? first.title
        : `${newCourses.length} nouvelles courses`;

    showToast(label);

    if ("vibrate" in navigator) {
        navigator.vibrate([160, 80, 160]);
    }

    await showMobileNotification("Nouvelle livraison", {
        body: label,
        tag: first.id,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        data: {
            url: "/telephone"
        }
    });
}

async function refreshMobile() {
    if (state.mobileBusy) {
        return;
    }

    const nextTasks = await getCourses();
    const newCourses = nextTasks.filter(task => task.status === "a_faire" && !state.seenIds.has(task.id));
    const nextSignature = coursesSignature(nextTasks);
    const hasChanged = nextSignature !== state.mobileSignature;

    state.tasks = nextTasks;
    state.mobileSignature = nextSignature;

    for (const task of nextTasks) {
        state.seenIds.add(task.id);
    }

    if (hasChanged) {
        renderMobile();
    }

    if (state.firstMobileLoad) {
        state.firstMobileLoad = false;
        return;
    }

    notifyNewCourses(newCourses);
}

async function changeMobileStatus(taskId, status) {
    state.mobileBusy = true;

    try {
        await setCourseStatus(taskId, status);
        const nextTasks = await getCourses();
        state.tasks = nextTasks;
        state.mobileSignature = coursesSignature(nextTasks);

        for (const task of nextTasks) {
            state.seenIds.add(task.id);
        }

        renderMobile();
    } catch (error) {
        showToast(error.message);
    } finally {
        state.mobileBusy = false;
    }
}

async function changeMobilePeriod(taskId, period) {
    state.mobileBusy = true;

    try {
        await setCoursePeriod(taskId, period);
        const nextTasks = await getCourses();
        state.tasks = nextTasks;
        state.mobileSignature = coursesSignature(nextTasks);

        for (const task of nextTasks) {
            state.seenIds.add(task.id);
        }

        renderMobile();
        showToast(`Course déplacée vers ${PERIOD_LABELS[period]}`);
    } catch (error) {
        showToast(error.message);
    } finally {
        state.mobileBusy = false;
    }
}

function initMobile() {
    const notifyButton = qs("#notify-button");
    registerMobileAppWorker();

    notifyButton.addEventListener("click", async () => {
        if (!("Notification" in window)) {
            showToast("Notifications non disponibles ici");
            return;
        }

        if (!window.isSecureContext && !isLocalhost()) {
            showToast("Notifications complètes : HTTPS ou application native requis");
            return;
        }

        try {
            await registerMobileAppWorker();
            const permission = await Notification.requestPermission();
            if (permission === "granted") {
                await showMobileNotification("Notifications activées", {
                    body: "Vous recevrez une alerte à chaque nouvelle livraison pendant que l'application est active.",
                    tag: "notifications-enabled",
                    icon: "/icons/icon-192.png",
                    badge: "/icons/icon-192.png",
                    data: {
                        url: "/telephone"
                    }
                });
                showToast("Notifications activées");
            } else {
                showToast("Notifications non activées");
            }
        } catch {
            showToast("Notifications non disponibles ici");
        }
    });

    qsa("[data-period-filter]").forEach(button => {
        button.addEventListener("click", () => {
            setPeriodFilter(button.dataset.periodFilter);
        });
    });

    qsa("[data-status-filter]").forEach(tab => {
        tab.addEventListener("click", () => {
            qsa("[data-status-filter]").forEach(item => item.classList.remove("active"));
            tab.classList.add("active");
            state.filter = tab.dataset.statusFilter;
            renderMobile();
        });
    });

    syncPeriodControls();
    refreshMobile();
    window.setInterval(refreshMobile, POLL_DELAY);
}

initTheme();

if (document.body.dataset.view === "desktop") {
    initDesktop();
}

if (document.body.dataset.view === "mobile") {
    initMobile();
}
