-- E-shop: kurzor notifikací nově zalistovaných produktů
ALTER TABLE `iml_portal_users`
  ADD COLUMN `products_seen_at` DATETIME(0) NULL AFTER `last_login_at`;
