DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'event_map_url'
  ) THEN
    ALTER TABLE products ADD COLUMN event_map_url TEXT;
    UPDATE products
    SET event_map_url = 'https://maps.app.goo.gl/EvBiV9ySLVDvHSaeA?g_st=ic'
    WHERE id = '290a10d8-68da-4235-a1c1-7f224ba03a09' AND product_type = 'event_ticket';
  END IF;
END $$;
