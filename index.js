require('dotenv').config();
const express = require('express')
const axios = require('axios')
const pkg = require('pg')

const app = express();
app.use(express.json());

const { Pool } = pkg;

const whatsapp_token = process.env.WHATSAPP_TOKEN;
const WEBHOOK_VERIFY_TOKEN = process.env.WEBHOOK_VERIFY_TOKEN;

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
});

(async () => {
    await pool.query(`
    CREATE TABLE IF NOT EXISTS chatbot_feedback (
      id SERIAL PRIMARY KEY,
      phone_number VARCHAR(20),
      feedback TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
    console.log("PostgreSQL connected & table ready");
})();


app.get("/", (req, res) => {
    res.send("WhatsApp chatbot ");
});

app.get('/webhook', (req, res) => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];
    if (mode === "subscribe" && token === WEBHOOK_VERIFY_TOKEN) {
        res.status(200).send(challenge);
    } else {
        res.sendStatus(403);
    }
})

app.post('/webhook', (req, res) => {
    try {
        const { entry } = req.body
        if (!entry || entry.length === 0) {
            return res.status(400).send('Invalid Request')
        }

        const changes = entry[0].changes
        if (!changes || changes.length === 0) {
            return res.status(400).send('Invalid')
        }

        const statuses = changes[0].value.statuses ? changes[0].value.statuses[0] : null
        const messages = changes[0].value.messages ? changes[0].value.messages[0] : null

        if (statuses) {
            //handle message status
            console.log(
                `MESSAGE STATUS UPDATE:
                ID: ${statuses.id},
                STATUS: ${statuses.status}`
            )
        }
        if (messages) {
            //handle received msgs
            if (messages.type === 'text') {
                if (messages.text.body.toLowerCase() === 'hi') {
                    replyMessage(messages.from, messages.id)
                }
            }

            if (messages.type === 'button' && messages.button) {
                const phone = messages.from;
                const feedback = messages.button.text;
                const selectedOption = messages.button.text;
                console.log(`User selected option: ${selectedOption}`);
                saveFeedback(phone, feedback);
                sendMessage(messages.from, "Thank you for your feedback!");
            }

            console.log(JSON.stringify(messages, null, 2))
        }
        res.status(200).send('Webhook processed')
    } catch (e) {
        console.error("Webhook error:", e);
        res.sendStatus(200);
    }
})

async function saveFeedback(phone, feedback) {
    await pool.query(
        "INSERT INTO chatbot_feedback (phone_number, feedback) VALUES ($1, $2)",
        [phone, feedback]
    );
    console.log("Feedback saved:", phone, feedback);
}

async function sendMessage(to, body) {
    await axios({
        url: `https://graph.facebook.com/v22.0/${process.env.PHONE_NUMBER_ID}/messages`,
        method: 'post',
        headers: {
            'Authorization': `Bearer ${whatsapp_token}`,
            'Content-Type': 'application/json'
        },
        data: JSON.stringify({
            messaging_product: 'whatsapp',
            to,
            type: 'text',
            text: {
                body: body
            }
        })
    })
}

async function replyMessage(to, messageId) {
    await axios({
        url: `https://graph.facebook.com/v22.0/${process.env.PHONE_NUMBER_ID}/messages`,
        method: 'post',
        headers: {
            'Authorization': `Bearer ${whatsapp_token}`,
            'Content-Type': 'application/json'
        },
        data: JSON.stringify({
            messaging_product: "whatsapp",
            to,
            type: "template",
            template: {
                name: "feedback",
                language: {
                    code: "en",
                },
            },
            context: {
                message_id: messageId
            }
        })
    })
}


const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
