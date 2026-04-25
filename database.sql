-- Warehouse Management Database Schema

-- Drop tables if they exist (for clean setup)
DROP TABLE IF EXISTS items CASCADE;
DROP TABLE IF EXISTS categories CASCADE;

-- Categories table
CREATE TABLE categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,
    icon VARCHAR(50) DEFAULT 'box'
);

-- Items table
CREATE TABLE items (
    id SERIAL PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    quantity INTEGER NOT NULL DEFAULT 0,
    unit VARCHAR(50) DEFAULT 'pcs',
    min_stock INTEGER NOT NULL DEFAULT 10,
    location VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create function to auto-update updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Create trigger for items
CREATE TRIGGER update_items_updated_at
    BEFORE UPDATE ON items
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Insert default categories
INSERT INTO categories (name, description, icon) VALUES
    ('Food', 'Perishable and non-perishable food items', 'utensils'),
    ('Mechanical', 'Mechanical parts, engines, and machinery components', 'cogs'),
    ('Electronics', 'Electronic devices, components, and accessories', 'microchip'),
    ('Clothing', 'Apparel, uniforms, and textile products', 'tshirt'),
    ('Tools', 'Hand tools, power tools, and equipment', 'wrench'),
    ('Furniture', 'Office and warehouse furniture', 'couch'),
    ('Chemicals', 'Chemicals, lubricants, and cleaning supplies', 'flask'),
    ('Packaging', 'Packaging materials, boxes, and supplies', 'box-open');

-- Insert sample items
INSERT INTO items (name, category_id, quantity, unit, min_stock, location) VALUES
    ('Rice - 50kg Bag', 1, 150, 'bags', 50, 'Aisle A-1'),
    ('Wheat Flour - 25kg', 1, 80, 'bags', 30, 'Aisle A-2'),
    ('Cooking Oil - 5L', 1, 45, 'bottles', 20, 'Aisle A-3'),
    ('Canned Tomatoes', 1, 200, 'cans', 100, 'Aisle A-4'),
    ('Engine Oil 10W-40', 2, 25, 'liters', 10, 'Zone B-1'),
    ('Brake Pads Set', 2, 40, 'sets', 15, 'Zone B-2'),
    ('Air Filter', 2, 60, 'pieces', 20, 'Zone B-3'),
    ('Spark Plugs', 2, 120, 'pieces', 50, 'Zone B-4'),
    ('Hydraulic Pump', 2, 5, 'units', 2, 'Zone B-5'),
    ('Laptop Dell Latitude', 3, 12, 'units', 5, 'Zone C-1'),
    ('Wireless Mouse', 3, 50, 'pieces', 20, 'Zone C-2'),
    ('USB-C Cable 2m', 3, 100, 'pieces', 40, 'Zone C-3'),
    ('Power Adapter 65W', 3, 30, 'pieces', 10, 'Zone C-4'),
    ('Safety Helmet', 4, 35, 'pieces', 15, 'Zone D-1'),
    ('Work Gloves', 4, 80, 'pairs', 30, 'Zone D-2'),
    ('Safety Boots Size 42', 4, 20, 'pairs', 10, 'Zone D-3'),
    ('Cordless Drill', 5, 8, 'units', 5, 'Zone E-1'),
    ('Hammer Set', 5, 15, 'sets', 10, 'Zone E-2'),
    ('Screwdriver Kit', 5, 25, 'sets', 15, 'Zone E-3'),
    ('Office Chair', 6, 10, 'units', 5, 'Zone F-1'),
    ('Desk 120x60cm', 6, 6, 'units', 3, 'Zone F-2'),
    ('Industrial Cleaner', 7, 18, 'liters', 10, 'Zone G-1'),
    ('Lubricant Spray', 7, 30, 'cans', 15, 'Zone G-2'),
    ('Cardboard Box Large', 8, 500, 'pieces', 200, 'Zone H-1'),
    ('Bubble Wrap Roll', 8, 40, 'rolls', 20, 'Zone H-2');

-- Create indexes for better performance
CREATE INDEX idx_items_category ON items(category_id);
CREATE INDEX idx_items_name ON items(name);
CREATE INDEX idx_items_location ON items(location);

-- Users table for authentication
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(100),
    role VARCHAR(20) DEFAULT 'user' CHECK (role IN ('admin', 'user', 'manager')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create trigger for users updated_at
CREATE TRIGGER update_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Insert default admin user (password: admin123)
INSERT INTO users (username, email, password_hash, full_name, role) VALUES
    ('admin', 'admin@warehouse.com', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'System Administrator', 'admin')
ON CONFLICT (username) DO NOTHING;
