-- What was bought in the shop, counted per period (src/lib/shop.ts): a study
-- day for the daily offers, a month for the monthly ones.
CREATE TABLE IF NOT EXISTS shop_purchases (
    period TEXT NOT NULL, -- day:YYYY-MM-DD or month:YYYY-MM
    item_id TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (period, item_id)
);
