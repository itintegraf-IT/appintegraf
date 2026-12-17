-- E-shop notifikace: datum zalistování (= přechod na aktivní)
ALTER TABLE `iml_products`
  ADD COLUMN `catalog_listed_at` DATETIME(0) NULL AFTER `item_status`;

CREATE INDEX `idx_iml_products_catalog_listed_at`
  ON `iml_products` (`catalog_listed_at`);
