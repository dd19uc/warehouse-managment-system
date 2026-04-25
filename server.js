const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const session = require('express-session');


const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || 'warehouse-secret-key-change-in-production';

// PostgreSQL configuration
const pool = new Pool({
    user: process.env.DB_USER || 'postgres',
    host: process.env.DB_HOST || 'localhost',
    database: process.env.DB_NAME || 'warehouse',
    password: process.env.DB_PASSWORD || 'postgres',
    port: process.env.DB_PORT || 5432,
});

// Middleware
app.use(cors({
    origin: true,
    credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session middleware
app.use(session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: false, // Set to true in production with HTTPS
        httpOnly: true,
        maxAge: 24 * 60 * 60 * 1000 // 24 hours
    }
}));

// Static files
app.use(express.static(path.join(__dirname, 'public')));

// ==================== AUTH MIDDLEWARE ====================

function requireAuth(req, res, next) {
    if (req.session && req.session.userId) {
        return next();
    }
    return res.status(401).json({ error: 'Unauthorized. Please log in.' });
}

function requireAdmin(req, res, next) {
    if (req.session && req.session.userId && req.session.userRole === 'admin') {
        return next();
    }
    return res.status(403).json({ error: 'Forbidden. Admin access required.' });
}

// ==================== AUTH ROUTES ====================

// Register
app.post('/api/auth/register', async (req, res) => {
    try {
        const { username, email, password, full_name } = req.body;

        // Validation
        const errors = [];
        if (!username || typeof username !== 'string' || username.trim().length < 3) {
            errors.push('Username must be at least 3 characters.');
        }
        if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            errors.push('Valid email is required.');
        }
        if (!password || typeof password !== 'string' || password.length < 6) {
            errors.push('Password must be at least 6 characters.');
        }
        if (errors.length > 0) {
            return res.status(400).json({ error: errors.join(' ') });
        }

        // Check if user exists
        const existingUser = await pool.query(
            'SELECT id FROM users WHERE username = $1 OR email = $2',
            [username.trim(), email.trim()]
        );
        if (existingUser.rows.length > 0) {
            return res.status(409).json({ error: 'Username or email already exists.' });
        }

        // Hash password
        const salt = await bcrypt.genSalt(12);
        const passwordHash = await bcrypt.hash(password, salt);

        // Create user
        const result = await pool.query(
            `INSERT INTO users (username, email, password_hash, full_name)
             VALUES ($1, $2, $3, $4)
             RETURNING id, username, email, full_name, role, created_at`,
            [username.trim(), email.trim(), passwordHash, full_name ? full_name.trim() : null]
        );

        const user = result.rows[0];

        // Auto-login after registration
        req.session.userId = user.id;
        req.session.username = user.username;
        req.session.userRole = user.role;

        res.status(201).json({
            message: 'Registration successful',
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                full_name: user.full_name,
                role: user.role
            }
        });
    } catch (err) {
        console.error('Register error:', err);
        res.status(500).json({ error: 'Failed to register user' });
    }
});

// Login
app.post('/api/auth/login', async (req, res) => {
    try {
        const { username, password } = req.body;

        if (!username || !password) {
            return res.status(400).json({ error: 'Username and password are required.' });
        }

        // Find user by username or email
        const result = await pool.query(
            `SELECT id, username, email, password_hash, full_name, role 
             FROM users 
             WHERE username = $1 OR email = $1`,
            [username.trim()]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'Invalid username or password.' });
        }

        const user = result.rows[0];

        // Verify password
        const validPassword = await bcrypt.compare(password, user.password_hash);
        if (!validPassword) {
            return res.status(401).json({ error: 'Invalid username or password.' });
        }

        // Create session
        req.session.userId = user.id;
        req.session.username = user.username;
        req.session.userRole = user.role;

        res.json({
            message: 'Login successful',
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                full_name: user.full_name,
                role: user.role
            }
        });
    } catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ error: 'Failed to log in' });
    }
});

// Logout
app.post('/api/auth/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).json({ error: 'Failed to log out' });
        }
        res.clearCookie('connect.sid');
        res.json({ message: 'Logout successful' });
    });
});

// Get current user
app.get('/api/auth/me', async (req, res) => {
    try {
        if (!req.session || !req.session.userId) {
            return res.json({ authenticated: false });
        }

        const result = await pool.query(
            `SELECT id, username, email, full_name, role, created_at 
             FROM users 
             WHERE id = $1`,
            [req.session.userId]
        );

        if (result.rows.length === 0) {
            return res.json({ authenticated: false });
        }

        const user = result.rows[0];
        res.json({
            authenticated: true,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                full_name: user.full_name,
                role: user.role
            }
        });
    } catch (err) {
        console.error('Auth me error:', err);
        res.status(500).json({ error: 'Failed to fetch user' });
    }
});

// ==================== PROTECTED API ROUTES ====================

// Get dashboard statistics
app.get('/api/stats', requireAuth, async (req, res) => {
    try {
        const totalItems = await pool.query('SELECT COUNT(*) FROM items');
        const totalCategories = await pool.query('SELECT COUNT(*) FROM categories');
        const lowStock = await pool.query(
            'SELECT COUNT(*) FROM items WHERE quantity <= min_stock'
        );
        const totalQuantity = await pool.query(
            'SELECT COALESCE(SUM(quantity), 0) as total FROM items'
        );
        const recentItems = await pool.query(
            `SELECT i.*, c.name as category_name 
             FROM items i 
             LEFT JOIN categories c ON i.category_id = c.id 
             ORDER BY i.updated_at DESC LIMIT 5`
        );

        res.json({
            totalItems: parseInt(totalItems.rows[0].count),
            totalCategories: parseInt(totalCategories.rows[0].count),
            lowStockItems: parseInt(lowStock.rows[0].count),
            totalQuantity: parseInt(totalQuantity.rows[0].total),
            recentItems: recentItems.rows
        });
    } catch (err) {
        console.error('Stats error:', err);
        res.status(500).json({ error: 'Failed to fetch statistics' });
    }
});

// Get all categories
app.get('/api/categories', requireAuth, async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM categories ORDER BY name'
        );
        res.json(result.rows);
    } catch (err) {
        console.error('Categories error:', err);
        res.status(500).json({ error: 'Failed to fetch categories' });
    }
});

// Get all items (with optional filters)
app.get('/api/items', requireAuth, async (req, res) => {
    try {
        const { search, category, lowstock } = req.query;
        let query = `
            SELECT i.*, c.name as category_name, c.icon as category_icon
            FROM items i
            LEFT JOIN categories c ON i.category_id = c.id
            WHERE 1=1
        `;
        const params = [];
        let paramCount = 0;

        if (search) {
            paramCount++;
            query += ` AND (i.name ILIKE $${paramCount} OR i.location ILIKE $${paramCount})`;
            params.push(`%${search}%`);
        }

        if (category) {
            paramCount++;
            query += ` AND i.category_id = $${paramCount}`;
            params.push(category);
        }

        if (lowstock === 'true') {
            query += ` AND i.quantity <= i.min_stock`;
        }

        query += ' ORDER BY i.updated_at DESC';

        const result = await pool.query(query, params);
        res.json(result.rows);
    } catch (err) {
        console.error('Items error:', err);
        res.status(500).json({ error: 'Failed to fetch items' });
    }
});

// Get single item
app.get('/api/items/:id', requireAuth, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT i.*, c.name as category_name 
             FROM items i 
             LEFT JOIN categories c ON i.category_id = c.id 
             WHERE i.id = $1`,
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Item not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error('Item error:', err);
        res.status(500).json({ error: 'Failed to fetch item' });
    }
});

// Validation helper
function validateItem(data) {
    const { name, quantity, unit, min_stock, location, category_id } = data;
    const errors = [];
    if (!name || typeof name !== 'string' || name.trim().length === 0) {
        errors.push('Name is required and must be a non-empty string.');
    }
    if (quantity === undefined || quantity === null || isNaN(parseInt(quantity)) || parseInt(quantity) < 0) {
        errors.push('Quantity is required and must be a non-negative integer.');
    }
    if (unit !== undefined && unit !== null && typeof unit !== 'string') {
        errors.push('Unit must be a string.');
    }
    if (min_stock !== undefined && min_stock !== null && (isNaN(parseInt(min_stock)) || parseInt(min_stock) < 0)) {
        errors.push('Minimum stock must be a non-negative integer.');
    }
    if (location !== undefined && location !== null && typeof location !== 'string') {
        errors.push('Location must be a string.');
    }
    if (category_id !== undefined && category_id !== null && category_id !== '' && (isNaN(parseInt(category_id)) || parseInt(category_id) <= 0)) {
        errors.push('Category ID must be a positive integer or empty.');
    }
    return errors;
}

// Create new item
app.post('/api/items', requireAuth, async (req, res) => {
    try {
        const validationErrors = validateItem(req.body);
        if (validationErrors.length > 0) {
            return res.status(400).json({ error: validationErrors.join(' ') });
        }
        const { name, category_id, quantity, unit, min_stock, location } = req.body;
        const result = await pool.query(
            `INSERT INTO items (name, category_id, quantity, unit, min_stock, location)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING *`,
            [name.trim(), category_id || null, parseInt(quantity), (unit || 'pcs').trim(), min_stock !== undefined ? parseInt(min_stock) : 10, location ? location.trim() : null]
        );
        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error('Create item error:', err);
        res.status(500).json({ error: 'Failed to create item' });
    }
});

// Update item
app.put('/api/items/:id', requireAuth, async (req, res) => {
    try {
        const validationErrors = validateItem(req.body);
        if (validationErrors.length > 0) {
            return res.status(400).json({ error: validationErrors.join(' ') });
        }
        const { name, category_id, quantity, unit, min_stock, location } = req.body;
        const result = await pool.query(
            `UPDATE items 
             SET name = $1, category_id = $2, quantity = $3, unit = $4, min_stock = $5, location = $6
             WHERE id = $7
             RETURNING *`,
            [name.trim(), category_id || null, parseInt(quantity), (unit || 'pcs').trim(), min_stock !== undefined ? parseInt(min_stock) : 10, location ? location.trim() : null, req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Item not found' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error('Update item error:', err);
        res.status(500).json({ error: 'Failed to update item' });
    }
});

// Delete item
app.delete('/api/items/:id', requireAuth, async (req, res) => {
    try {
        const result = await pool.query(
            'DELETE FROM items WHERE id = $1 RETURNING *',
            [req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Item not found' });
        }
        res.json({ message: 'Item deleted successfully' });
    } catch (err) {
        console.error('Delete item error:', err);
        res.status(500).json({ error: 'Failed to delete item' });
    }
});

// ==================== START SERVER ====================

app.listen(PORT, () => {
    console.log(`🚀 Warehouse Management Server running on http://localhost:${PORT}`);
    console.log(`📦 API Documentation:`);
    console.log(`   POST /api/auth/register - Register new user`);
    console.log(`   POST /api/auth/login    - Login user`);
    console.log(`   POST /api/auth/logout   - Logout user`);
    console.log(`   GET  /api/auth/me       - Get current user`);
    console.log(`   GET  /api/stats         - Dashboard statistics`);
    console.log(`   GET  /api/categories    - All categories`);
    console.log(`   GET  /api/items         - All items (with search/filter)`);
    console.log(`   POST /api/items         - Create item`);
    console.log(`   PUT  /api/items/:id     - Update item`);
    console.log(`   DELETE /api/items/:id   - Delete item`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    pool.end();
    process.exit(0);
});

