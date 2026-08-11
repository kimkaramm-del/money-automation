require("dotenv").config();

const apiKey = process.env.OPENROUTER_API_KEY;

async function askDeepSeek(message) {
    if (!apiKey) {
        throw new Error("لم يتم وضع OPENROUTER_API_KEY في ملف .env");
    }

    const response = await fetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
            method: "POST",
            headers: {
                "Authorization": "Bearer " + apiKey,
                "Content-Type": "application/json",
                "HTTP-Referer": "http://127.0.0.1:3000",
                "X-Title": "Amwaly"
            },
            body: JSON.stringify({
                model: "openrouter/free",
                messages: [
                    {
                        role: "system",
                        content:
                            "أنت مساعد مالي شخصي داخل تطبيق أموالي. " +
                            "حلل البيانات المالية بدقة. " +
                            "لا تخترع أي أرقام أو عمليات غير موجودة. " +
                            "أجب بالعربية بشكل واضح ومختصر وعملي. " +
                            "استخدم الليرة السورية ل.س عند ذكر المبالغ."
                    },
                    {
                        role: "user",
                        content: message
                    }
                ],
                stream: false
            })
        }
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(
            data?.error?.message ||
            `OpenRouter HTTP ${response.status}`
        );
    }

    const answer = data?.choices?.[0]?.message?.content;

    if (!answer) {
        throw new Error("OpenRouter لم يرجع إجابة");
    }

    return answer;
}

module.exports = { askDeepSeek };
