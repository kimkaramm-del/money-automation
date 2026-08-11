require("dotenv").config();
const express = require("express");
const path = require("path");
const db = require("./database");
const { askDeepSeek } = require("./ai");

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));


/* =========================
   Helpers
========================= */

function currentMonth() {
    const now = new Date();

    return [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, "0")
    ].join("-");
}


function monthRange(month) {

    if (!/^\d{4}-\d{2}$/.test(month)) {
        throw new Error("صيغة الشهر غير صحيحة");
    }

    const [year, monthNumber] = month.split("-").map(Number);

    const start = `${year}-${String(monthNumber).padStart(2, "0")}-01T00:00:00.000Z`;

    const nextDate = new Date(Date.UTC(
        year,
        monthNumber,
        1
    ));

    const end = nextDate.toISOString();

    return { start, end };
}


/* =========================
   Status
========================= */

app.get("/api/status", (req, res) => {

    res.json({
        status: "online",
        app: "Money Automation",
        month: currentMonth()
    });

});


/* =========================
   Transactions
========================= */

app.post("/api/transactions", (req, res) => {

    try {

        const {
            type,
            amount,
            category,
            note
        } = req.body;

        if (!["income", "expense"].includes(type)) {

            return res.status(400).json({
                error: "نوع العملية غير صحيح"
            });

        }

        if (!amount || Number(amount) <= 0) {

            return res.status(400).json({
                error: "المبلغ غير صحيح"
            });

        }

        if (!category) {

            return res.status(400).json({
                error: "التصنيف مطلوب"
            });

        }

        const createdAt =
            new Date().toISOString();

        const result = db.prepare(`
            INSERT INTO transactions
            (type, amount, category, note, created_at)
            VALUES (?, ?, ?, ?, ?)
        `).run(
            type,
            Number(amount),
            category,
            note || "",
            createdAt
        );

        res.json({
            success: true,
            id: result.lastInsertRowid
        });

    } catch (error) {

        res.status(500).json({
            error: error.message
        });

    }

});


/*
    السجل الكامل
    لا يتم حذفه عند بداية الشهر
*/

app.get("/api/transactions", (req, res) => {

    const transactions = db.prepare(`
        SELECT *
        FROM transactions
        ORDER BY datetime(created_at) DESC
    `).all();

    res.json(transactions);

});


/* =========================
   Current balance
========================= */

/*
    الرصيد الكلي لكل الأشهر
*/

app.get("/api/balance", (req, res) => {

    const result = db.prepare(`
        SELECT
            COALESCE(
                SUM(
                    CASE
                        WHEN type = 'income'
                        THEN amount
                        ELSE -amount
                    END
                ),
                0
            ) AS balance
        FROM transactions
    `).get();

    res.json(result);

});


/* =========================
   Current month stats
========================= */

app.get("/api/stats", (req, res) => {

    const month = currentMonth();

    const { start, end } =
        monthRange(month);

    const result = db.prepare(`
        SELECT

            COALESCE(
                SUM(
                    CASE
                        WHEN type = 'income'
                        THEN amount
                        ELSE 0
                    END
                ),
                0
            ) AS income,

            COALESCE(
                SUM(
                    CASE
                        WHEN type = 'expense'
                        THEN amount
                        ELSE 0
                    END
                ),
                0
            ) AS expenses,

            COUNT(*) AS transactions

        FROM transactions

        WHERE created_at >= ?
        AND created_at < ?
    `).get(start, end);

    res.json({
        month,
        income: result.income,
        expenses: result.expenses,
        transactions: result.transactions,
        remaining:
            Number(result.income) -
            Number(result.expenses)
    });

});


/* =========================
   Monthly history
========================= */

app.get("/api/months", (req, res) => {

    try {

        const months = db.prepare(`
            SELECT
                substr(created_at, 1, 7) AS month,

                COALESCE(
                    SUM(
                        CASE
                            WHEN type = 'income'
                            THEN amount
                            ELSE 0
                        END
                    ),
                    0
                ) AS income,

                COALESCE(
                    SUM(
                        CASE
                            WHEN type = 'expense'
                            THEN amount
                            ELSE 0
                        END
                    ),
                    0
                ) AS expenses,

                COUNT(*) AS transactions

            FROM transactions

            GROUP BY substr(created_at, 1, 7)

            ORDER BY month DESC
        `).all();


        /*
         * المتبقي لكل شهر:
         * دخل الشهر - مصروف الشهر
         *
         * الرصيد المتراكم:
         * مجموع كل الدخل - مجموع كل المصروف
         * حتى نهاية ذلك الشهر.
         */

        const allTransactions = db.prepare(`
            SELECT
                type,
                amount,
                substr(created_at, 1, 7) AS month
            FROM transactions
            ORDER BY created_at ASC
        `).all();


        let cumulativeBalance = 0;

        const cumulativeByMonth = {};


        for (const transaction of allTransactions) {

            if (transaction.type === "income") {
                cumulativeBalance += Number(transaction.amount);
            } else {
                cumulativeBalance -= Number(transaction.amount);
            }

            cumulativeByMonth[transaction.month] =
                cumulativeBalance;
        }


        const result = months.map(item => {

            const income =
                Number(item.income || 0);

            const expenses =
                Number(item.expenses || 0);

            const remaining =
                income - expenses;

            const cumulative =
                Number(
                    cumulativeByMonth[item.month] || 0
                );

            return {
                month: item.month,
                income,
                expenses,
                remaining,
                cumulativeBalance: cumulative,
                transactions: Number(item.transactions || 0)
            };

        });


        res.json(result);

    } catch (error) {

        console.error("MONTHS ERROR:", error);

        res.status(500).json({
            error: error.message
        });
    }

});;


/* =========================
   Specific month
========================= */

app.get("/api/month/:month", (req, res) => {

    try {

        const month = req.params.month;

        const { start, end } =
            monthRange(month);

        const stats = db.prepare(`
            SELECT

                COALESCE(
                    SUM(
                        CASE
                            WHEN type = 'income'
                            THEN amount
                            ELSE 0
                        END
                    ),
                    0
                ) AS income,

                COALESCE(
                    SUM(
                        CASE
                            WHEN type = 'expense'
                            THEN amount
                            ELSE 0
                        END
                    ),
                    0
                ) AS expenses,

                COUNT(*) AS transactions

            FROM transactions

            WHERE created_at >= ?
            AND created_at < ?
        `).get(start, end);


        const transactions = db.prepare(`
            SELECT *
            FROM transactions
            WHERE created_at >= ?
            AND created_at < ?
            ORDER BY datetime(created_at) DESC
        `).all(start, end);


        const categories = db.prepare(`
            SELECT
                category,
                SUM(amount) AS total
            FROM transactions
            WHERE type = 'expense'
            AND created_at >= ?
            AND created_at < ?
            GROUP BY category
            ORDER BY total DESC
        `).all(start, end);


        res.json({

            month,

            income: stats.income,

            expenses: stats.expenses,

            remaining:
                Number(stats.income) -
                Number(stats.expenses),

            transactions: stats.transactions,

            categories,

            transactionsList: transactions

        });

    } catch (error) {

        res.status(400).json({
            error: error.message
        });

    }

});


/* =========================
   AI
========================= */

app.post("/api/ai", async (req, res) => {

    try {

        const userMessage =
            req.body.message || "";

        const month = currentMonth();

        const { start, end } =
            monthRange(month);

        /* =========================
           CURRENT MONTH STATS
        ========================= */

        const stats = db.prepare(`
            SELECT

                COALESCE(
                    SUM(
                        CASE
                            WHEN type = 'income'
                            THEN amount
                            ELSE 0
                        END
                    ),
                    0
                ) AS income,

                COALESCE(
                    SUM(
                        CASE
                            WHEN type = 'expense'
                            THEN amount
                            ELSE 0
                        END
                    ),
                    0
                ) AS expenses,

                COUNT(*) AS transactions

            FROM transactions

            WHERE created_at >= ?
            AND created_at < ?
        `).get(start, end);


        /* =========================
           REMAINING THIS MONTH
        ========================= */

        const remaining =
            Number(stats.income || 0) -
            Number(stats.expenses || 0);


        /* =========================
           EXPENSE CATEGORIES
        ========================= */

        const categories = db.prepare(`
            SELECT
                category,
                SUM(amount) AS total
            FROM transactions
            WHERE type = 'expense'
            AND created_at >= ?
            AND created_at < ?
            GROUP BY category
            ORDER BY total DESC
        `).all(start, end);


        /* =========================
           CURRENT TOTAL BALANCE
        ========================= */

        const balance = db.prepare(`
            SELECT
                COALESCE(
                    SUM(
                        CASE
                            WHEN type = 'income'
                            THEN amount
                            ELSE -amount
                        END
                    ),
                    0
                ) AS balance
            FROM transactions
        `).get();


        /* =========================
           RECENT TRANSACTIONS
        ========================= */

        const transactions = db.prepare(`
            SELECT
                type,
                amount,
                category,
                note,
                created_at
            FROM transactions
            WHERE created_at >= ?
            AND created_at < ?
            ORDER BY datetime(created_at) DESC
            LIMIT 30
        `).all(start, end);


        /* =========================
           DATA FOR AI
        ========================= */

        const financialData = {

            الشهر_الحالي: month,

            الرصيد_الكلي:
                Number(balance.balance || 0),

            دخل_الشهر:
                Number(stats.income || 0),

            مصروف_الشهر:
                Number(stats.expenses || 0),

            المتبقي_هذا_الشهر:
                remaining,

            عدد_العمليات:
                Number(stats.transactions || 0),

            المصروف_حسب_التصنيف:
                categories,

            عمليات_الشهر:
                transactions

        };


        const prompt = `
أنت المساعد المالي الذكي داخل تطبيق "أموالي".

هذه هي البيانات المالية الحقيقية من التطبيق:

${JSON.stringify(financialData, null, 2)}

مهم جداً:
- لا تخترع أي رقم.
- استخدم الأرقام الموجودة في البيانات فقط.
- "المتبقي هذا الشهر" يساوي دخل الشهر ناقص مصروف الشهر.
- عندما يطلب المستخدم تحليل وضعه المالي، اذكر صراحة:
  1. دخل الشهر
  2. مصروف الشهر
  3. المتبقي هذا الشهر
  4. الرصيد الكلي
- إذا سأل المستخدم "كم تبقى؟" أو "شو بقي معي؟"، أعطه قيمة "المتبقي_هذا_الشهر".
- إذا كانت البيانات غير كافية، قل ذلك بوضوح.
- أجب بالعربية.
- كن مختصراً وواضحاً.

رسالة المستخدم:
${userMessage}
`;


        const answer =
            await askDeepSeek(prompt);


        res.json({
            success: true,
            answer
        });


    } catch (error) {

        console.error("AI ERROR:", error);

        res.status(500).json({
            error: error.message
        });

    }

});;


/* =========================
   Reset
========================= */

app.delete("/api/reset", (req, res) => {
    try {
        const token = req.get("X-Reset-Token");

        if (!process.env.RESET_TOKEN) {
            console.error("RESET_TOKEN غير مضبوط");
            return res.status(503).json({
                success: false,
                error: "خدمة التصفير غير مهيأة"
            });
        }

        if (!token || token !== process.env.RESET_TOKEN) {
            return res.status(403).json({
                success: false,
                error: "رمز الحماية غير صحيح"
            });
        }

        db.exec(`
            DELETE FROM transactions;
            DELETE FROM budgets;
        `);

        res.json({
            success: true,
            message: "تم تصفير البيانات"
        });

    } catch (error) {
        console.error("RESET ERROR:", error);

        res.status(500).json({
            success: false,
            error: "تعذر تصفير البيانات"
        });
    }
});

// Local-only reset endpoint: RESET_TOKEN stays on the server.
app.delete("/api/reset-local", (req, res) => {
    try {
        const token = process.env.RESET_TOKEN;

        if (!process.env.RESET_TOKEN) {
            console.error("RESET_TOKEN غير مضبوط");
            return res.status(503).json({
                success: false,
                error: "خدمة التصفير غير مهيأة"
            });
        }

        if (!token || token !== process.env.RESET_TOKEN) {
            return res.status(403).json({
                success: false,
                error: "رمز الحماية غير صحيح"
            });
        }

        db.exec(`
            DELETE FROM transactions;
            DELETE FROM budgets;
        `);

        res.json({
            success: true,
            message: "تم تصفير البيانات"
        });

    } catch (error) {
        console.error("RESET ERROR:", error);

        res.status(500).json({
            success: false,
            error: "تعذر تصفير البيانات"
        });
    }
});
/* =========================
   Server
========================= */

app.listen(PORT, "0.0.0.0", () => {

    console.log("");
    console.log("💰 Money Automation");
    console.log(`http://127.0.0.1:${PORT}`);
    console.log("");

});
