const balanceEl = document.getElementById("balance");
const incomeEl = document.getElementById("income");
const expensesEl = document.getElementById("expenses");
const remainingEl = document.getElementById("remaining");
const currentMonthLabel = document.getElementById("currentMonthLabel");
const transactionList = document.getElementById("transactionList");

const modal = document.getElementById("modal");
const settingsModal = document.getElementById("settingsModal");
const historyModal = document.getElementById("historyModal");

const form = document.getElementById("transactionForm");
const typeInput = document.getElementById("transactionType");
const category = document.getElementById("category");
const categoryLabel = document.getElementById("categoryLabel");
const modalTitle = document.getElementById("modalTitle");

const aiModal = document.getElementById("aiModal");
const aiForm = document.getElementById("aiForm");
const aiInput = document.getElementById("aiInput");
const aiMessages = document.getElementById("aiMessages");
const aiButton = document.querySelector(".ai-fab");

let currentMonth = new Date().toISOString().slice(0, 7);

function money(value) {
    return Number(value || 0).toLocaleString("ar-SY");
}

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

const API_BASE =
    window.location.protocol === "capacitor:"
        ? "https://money-automation.onrender.com"
        : "";

async function api(url, options = {}) {
    const response = await fetch(API_BASE + url, options);
    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || "حدث خطأ");
    }

    return data;
}

function monthName(month) {
    const [year, m] = month.split("-");

    const date = new Date(
        Number(year),
        Number(m) - 1,
        1
    );

    return date.toLocaleDateString("ar-SY", {
        month: "long",
        year: "numeric"
    });
}

/* =========================
   MAIN DATA
========================= */

async function loadData() {
    try {
        const stats = await api("/api/stats");

        const income = Number(stats.income || 0);
        const expenses = Number(stats.expenses || 0);
        const remaining = income - expenses;

        if (balanceEl) balanceEl.textContent = money(remaining);
        if (incomeEl) incomeEl.textContent = money(income);
        if (expensesEl) expensesEl.textContent = money(expenses);
        if (remainingEl) remainingEl.textContent = money(remaining);

        if (currentMonthLabel) {
            currentMonthLabel.textContent =
                monthName(stats.month || currentMonth);
        }

        const transactions =
            await api("/api/transactions?month=" + currentMonth);

        renderTransactions(transactions);

    } catch (error) {
        console.error(error);
        alert("تعذر تحميل البيانات: " + error.message);
    }
}

function renderTransactions(transactions) {
    if (!transactionList) return;

    if (!transactions.length) {
        transactionList.innerHTML =
            '<div class="empty">لا توجد عمليات في هذا الشهر</div>';
        return;
    }

    transactionList.innerHTML = transactions.map(item => {

        const income = item.type === "income";
        const sign = income ? "+" : "-";

        const date = new Date(item.created_at)
            .toLocaleString("ar-SY", {
                day: "2-digit",
                month: "2-digit",
                hour: "2-digit",
                minute: "2-digit"
            });

        return `
            <div class="transaction">

                <div class="transaction-info">
                    <strong>${escapeHtml(item.category)}</strong>

                    <small>
                        ${escapeHtml(item.note || "")}
                        ${item.note ? " • " : ""}
                        ${date}
                    </small>
                </div>

                <div class="transaction-amount ${item.type}">
                    ${sign}${money(item.amount)}
                </div>

            </div>
        `;
    }).join("");
}

/* =========================
   TRANSACTION MODAL
========================= */

function openModal(type) {
    if (!modal) return;

    typeInput.value = type;

    modalTitle.textContent =
        type === "income"
            ? "إضافة دخل"
            : "إضافة مصروف";

    if (type === "income") {

        categoryLabel.textContent = "مصدر الدخل";

        category.innerHTML = `
            <option value="راتب">راتب</option>
            <option value="عمل حر">عمل حر</option>
            <option value="بيع">بيع</option>
            <option value="هدية">هدية</option>
            <option value="تحويل">تحويل</option>
            <option value="استثمار">استثمار</option>
            <option value="أخرى">أخرى</option>
        `;

    } else {

        categoryLabel.textContent = "تصنيف المصروف";

        category.innerHTML = `
            <option value="طعام">طعام</option>
            <option value="مواصلات">مواصلات</option>
            <option value="تسوق">تسوق</option>
            <option value="فواتير">فواتير</option>
            <option value="ترفيه">ترفيه</option>
            <option value="أخرى">أخرى</option>
        `;
    }

    modal.classList.add("active");

    document.getElementById("amount").value = "";
    document.getElementById("note").value = "";

    setTimeout(() => {
        document.getElementById("amount").focus();
    }, 100);
}

function closeModal() {
    if (modal) {
        modal.classList.remove("active");
    }
}

/* =========================
   FORM
========================= */

if (form) {
    form.addEventListener("submit", async event => {

        event.preventDefault();

        const amount =
            Number(document.getElementById("amount").value);

        if (!amount || amount <= 0) {
            alert("أدخل مبلغاً صحيحاً");
            return;
        }

        try {

            await api("/api/transactions", {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    type: typeInput.value,
                    amount,
                    category: category.value,
                    note: document.getElementById("note").value
                })
            });

            closeModal();

            await loadData();

        } catch (error) {
            alert(error.message);
        }
    });
}

/* =========================
   SETTINGS
========================= */

function openSettings() {
    if (settingsModal) {
        settingsModal.classList.add("active");
    }
}

function closeSettings() {
    if (settingsModal) {
        settingsModal.classList.remove("active");
    }
}

async function resetAllData() {

    if (!confirm("هل تريد تصفير جميع البيانات؟")) return;

    if (!confirm("سيتم حذف جميع العمليات نهائياً. هل أنت متأكد؟")) {
        return;
    }

    try {

        await api("/api/reset-local", {
            method: "DELETE"
        });

        closeSettings();

        await loadData();

        alert("تم تصفير البيانات بنجاح.");

    } catch (error) {
        alert(error.message);
    }
}

/* =========================
   HISTORY
========================= */

async function openHistory() {

    if (!historyModal) return;

    historyModal.classList.add("active");

    await showMonthsList();
}

function closeHistory() {
    if (historyModal) {
        historyModal.classList.remove("active");
    }
}

async function showMonthsList() {

    const monthsList =
        document.getElementById("monthsList");

    const monthDetails =
        document.getElementById("monthDetails");

    if (monthsList) {
        monthsList.style.display = "";
    }

    if (monthDetails) {
        monthDetails.style.display = "none";
    }

    try {

        const months = await api("/api/months");

        if (!monthsList) return;

        if (!months.length) {

            monthsList.innerHTML =
                '<div class="empty">لا يوجد سجل شهري بعد</div>';

            return;
        }

        monthsList.innerHTML = months.map(item => {

            const remaining =
                Number(item.income || 0) -
                Number(item.expenses || 0);

            return `
                <button
                    type="button"
                    class="month-item"
                    onclick="showMonthDetails('${escapeHtml(item.month)}')"
                >
                    <div>
                        <strong>${monthName(item.month)}</strong>
                        <small>
                            ${item.transactions || 0} عملية
                        </small>
                    </div>

                    <div class="month-summary">
                        <span>دخل ${money(item.income)} ل.س</span>
                        <span>مصروف ${money(item.expenses)} ل.س</span>
                        <b>${money(remaining)} ل.س</b>
                    </div>
                </button>
            `;

        }).join("");

    } catch (error) {

        monthsList.innerHTML =
            `<div class="empty">${escapeHtml(error.message)}</div>`;
    }
}

async function showMonthDetails(month) {

    const monthsList =
        document.getElementById("monthsList");

    const monthDetails =
        document.getElementById("monthDetails");

    if (monthsList) {
        monthsList.style.display = "none";
    }

    if (monthDetails) {
        monthDetails.style.display = "";
    }

    try {

        const data =
            await api("/api/month/" + month);

        document.getElementById("detailMonth").textContent =
            monthName(data.month);

        document.getElementById("detailIncome").textContent =
            money(data.income);

        document.getElementById("detailExpenses").textContent =
            money(data.expenses);

        document.getElementById("detailRemaining").textContent =
            money(data.remaining);

        const breakdown =
            document.getElementById("categoryBreakdown");

        if (breakdown) {

            if (!data.categories || !data.categories.length) {

                breakdown.innerHTML =
                    '<div class="empty">لا توجد مصروفات</div>';

            } else {

                breakdown.innerHTML =
                    data.categories.map(item => `
                        <div class="category-row">
                            <span>${escapeHtml(item.category)}</span>
                            <strong>${money(item.total)} ل.س</strong>
                        </div>
                    `).join("");
            }
        }

        const historyList =
            document.getElementById("historyTransactionList");

        if (historyList) {

            if (!data.transactionsList.length) {

                historyList.innerHTML =
                    '<div class="empty">لا توجد عمليات</div>';

            } else {

                historyList.innerHTML =
                    data.transactionsList.map(item => {

                        const income =
                            item.type === "income";

                        return `
                            <div class="transaction">

                                <div class="transaction-info">
                                    <strong>
                                        ${escapeHtml(item.category)}
                                    </strong>

                                    <small>
                                        ${escapeHtml(item.note || "")}
                                    </small>
                                </div>

                                <div class="transaction-amount ${item.type}">
                                    ${income ? "+" : "-"}${money(item.amount)}
                                </div>

                            </div>
                        `;

                    }).join("");
            }
        }

    } catch (error) {

        alert(error.message);

    }
}

/* =========================
   AI
========================= */

function openAIChat() {

    if (!aiModal) return;

    aiModal.classList.add("active");

    if (aiButton) {
        aiButton.style.display = "none";
    }

    setTimeout(() => {
        if (aiInput) aiInput.focus();
    }, 100);
}

function closeAIChat() {

    if (!aiModal) return;

    aiModal.classList.remove("active");

    if (aiButton) {
        aiButton.style.display = "";
    }
}

function addAIMessage(text, type) {

    if (!aiMessages) return null;

    const message =
        document.createElement("div");

    message.className =
        "ai-message " + type;

    message.textContent = text;

    aiMessages.appendChild(message);

    aiMessages.scrollTop =
        aiMessages.scrollHeight;

    return message;
}

async function sendAIMessage(event) {

    event.preventDefault();

    const message =
        aiInput.value.trim();

    if (!message) return;

    addAIMessage(message, "user");

    aiInput.value = "";

    const loading =
        addAIMessage("أحلل بياناتك...", "assistant");

    try {

        const response =
            await api("/api/ai", {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    message
                })
            });

        loading.textContent =
            response.answer || "لم يصل رد من المساعد.";

    } catch (error) {

        loading.textContent =
            "حدث خطأ: " + error.message;
    }

    aiMessages.scrollTop =
        aiMessages.scrollHeight;
}

if (aiForm) {
    aiForm.addEventListener("submit", sendAIMessage);
}

if (aiModal) {

    aiModal.addEventListener("click", event => {

        if (event.target === aiModal) {
            closeAIChat();
        }

    });
}

/* =========================
   GLOBAL FUNCTIONS
   Required by index.html onclick
========================= */

window.openModal = openModal;
window.closeModal = closeModal;

window.openSettings = openSettings;
window.closeSettings = closeSettings;
window.resetAllData = resetAllData;

window.openHistory = openHistory;
window.closeHistory = closeHistory;
window.showMonthsList = showMonthsList;
window.showMonthDetails = showMonthDetails;

window.openAIChat = openAIChat;
window.closeAIChat = closeAIChat;

/* =========================
   START
========================= */

loadData();
