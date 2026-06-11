const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcrypt');
const multer = require('multer');
const path = require('path');
const schedule = require('node-schedule');
const fs = require('fs');
const nodemailer = require('nodemailer');

const app = express();
const port = 3000;

// Middleware
app.use(express.json());
app.use(express.static('public'));
app.use('/uploads', express.static('uploads'));

// SQLite Database
const db = new sqlite3.Database('database.sqlite', (err) => {
    if (err) console.error('Database connection error:', err);
    else console.log('Connected to SQLite database');
});

// Initialize database tables
db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        recipient TEXT NOT NULL,
        type TEXT NOT NULL,
        content TEXT,
        media_path TEXT,
        send_time TEXT NOT NULL,
        status TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id)
    )`);
});

// Nodemailer setup
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: 'srijagoundla@gmail.com', // Replace with your Gmail address
        pass: 'biecomvrxkqulouc'     // Replace with Gmail App Password
    }
});

// File upload setup
const storage = multer.diskStorage({
    destination: './uploads/',
    filename: (req, file, cb) => {
        cb(null, Date.now() + path.extname(file.originalname));
    }
});
const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
    fileFilter: (req, file, cb) => {
        const filetypes = /jpeg|jpg|png|mp4|mov/;
        const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = filetypes.test(file.mimetype);
        if (extname && mimetype) cb(null, true);
        else cb(new Error('Only images and videos allowed!'));
    }
}).single('media_file');

// Signup
app.post('/api/signup', async (req, res) => {
    const { username, email, password } = req.body;
    if (!username || !email || !password) {
        return res.status(400).json({ error: 'All fields are required' });
    }
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        db.run('INSERT INTO users (username, email, password) VALUES (?, ?, ?)', 
            [username, email, hashedPassword], 
            function (err) {
                if (err) return res.status(400).json({ error: 'Email already exists' });
                res.json({ message: 'Signup successful' });
            }
        );
    } catch (err) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Login
app.post('/api/login', (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ error: 'All fields are required' });
    }
    db.get('SELECT * FROM users WHERE email = ?', [email], async (err, user) => {
        if (err || !user) return res.status(400).json({ error: 'Invalid email or password' });
        const match = await bcrypt.compare(password, user.password);
        if (!match) return res.status(400).json({ error: 'Invalid email or password' });
        res.json({ user: { id: user.id, username: user.username, email: user.email } });
    });
});

// Schedule Item
app.post('/api/schedule', upload, (req, res) => {
    const { user_id, recipient, item_type, content, send_time } = req.body;
    const media_path = req.file ? `/uploads/${req.file.filename}` : null;

    if (!user_id || !recipient || !item_type || !send_time) {
        return res.status(400).json({ error: 'Required fields missing' });
    }
    if (item_type === 'message' && !content) {
        return res.status(400).json({ error: 'Message content required' });
    }
    if (item_type !== 'message' && !media_path) {
        return res.status(400).json({ error: 'Media file required' });
    }
    if (new Date(send_time) <= new Date()) {
        return res.status(400).json({ error: 'Send time must be in the future' });
    }

    db.run('INSERT INTO items (user_id, recipient, type, content, media_path, send_time, status) VALUES (?, ?, ?, ?, ?, ?, ?)', 
        [user_id, recipient, item_type, content, media_path, send_time, 'scheduled'], 
        function (err) {
            if (err) return res.status(500).json({ error: 'Error scheduling item' });
            const itemId = this.lastInsertId;
            // Schedule the sending
            const job = schedule.scheduleJob(new Date(send_time), () => {
                const mailOptions = {
                    from: 'srijagoundla@gmail.com', // Replace with your Gmail address
                    to: recipient,
                    subject: `Scheduled ${item_type} from Media Scheduler`,
                    text: item_type === 'message' ? content : 'See attached media',
                    attachments: item_type !== 'message' ? [{
                        path: path.join(__dirname, '.' + media_path)
                    }] : []
                };
                transporter.sendMail(mailOptions, (error, info) => {
                    if (error) {
                        console.error('Email sending error:', error);
                        db.run('UPDATE items SET status = ? WHERE id = ?', ['failed', itemId]);
                    } else {
                        console.log('Email sent:', info.response);
                        db.run('UPDATE items SET status = ? WHERE id = ?', ['sent', itemId]);
                    }
                });
            });
            res.json({ message: 'Item scheduled successfully' });
        }
    );
});

// Get Scheduled Items
app.get('/api/items/:user_id', (req, res) => {
    const { user_id } = req.params;
    db.all('SELECT * FROM items WHERE user_id = ?', [user_id], (err, items) => {
        if (err) return res.status(500).json({ error: 'Error fetching items' });
        res.json({ items });
    });
});

// Delete Item
app.delete('/api/items/:id', (req, res) => {
    const { id } = req.params;
    db.get('SELECT media_path FROM items WHERE id = ?', [id], (err, item) => {
        if (err || !item) return res.status(400).json({ error: 'Item not found' });
        if (item.media_path) {
            fs.unlink(`.${item.media_path}`, (err) => {
                if (err) console.error('Error deleting file:', err);
            });
        }
        db.run('DELETE FROM items WHERE id = ?', [id], (err) => {
            if (err) return res.status(500).json({ error: 'Error deleting item' });
            res.json({ message: 'Item deleted' });
        });
    });
});

// Start server
app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});