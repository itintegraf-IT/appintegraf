-- Náhrady materiálů u IML produktů (Papír / Fólie) — primární zůstává ve FK na iml_products.
CREATE TABLE IF NOT EXISTS `iml_product_material_alternates` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `product_id` INT NOT NULL,
  `category_code` VARCHAR(20) NOT NULL,
  `material_id` INT NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_iml_product_material_alt` (`product_id`, `material_id`),
  KEY `idx_iml_product_material_alt_product_cat` (`product_id`, `category_code`),
  KEY `idx_iml_product_material_alt_material` (`material_id`),
  CONSTRAINT `fk_iml_product_material_alt_product`
    FOREIGN KEY (`product_id`) REFERENCES `iml_products` (`id`)
    ON DELETE CASCADE ON UPDATE NO ACTION,
  CONSTRAINT `fk_iml_product_material_alt_material`
    FOREIGN KEY (`material_id`) REFERENCES `materials` (`id`)
    ON DELETE RESTRICT ON UPDATE NO ACTION
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
