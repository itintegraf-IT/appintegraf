-- IML zákaznický e-shop: účty portálu + tokeny nastavení hesla

CREATE TABLE IF NOT EXISTS `iml_portal_users` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `customer_id` INT NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `password_hash` VARCHAR(255) NULL,
  `name` VARCHAR(255) NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  `password_set_at` DATETIME(0) NULL,
  `last_login_at` DATETIME(0) NULL,
  `created_by` INT NULL,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `iml_portal_users_email_key` (`email`),
  KEY `iml_portal_users_customer_id_idx` (`customer_id`),
  KEY `iml_portal_users_created_by_idx` (`created_by`),
  CONSTRAINT `iml_portal_users_customer_id_fkey`
    FOREIGN KEY (`customer_id`) REFERENCES `iml_customers` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `iml_portal_users_created_by_fkey`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE NO ACTION
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `iml_portal_password_tokens` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `portal_user_id` INT NOT NULL,
  `token_hash` VARCHAR(64) NOT NULL,
  `expires_at` DATETIME(0) NOT NULL,
  `used_at` DATETIME(0) NULL,
  `created_by` INT NULL,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `iml_portal_password_tokens_token_hash_key` (`token_hash`),
  KEY `iml_portal_password_tokens_portal_user_id_idx` (`portal_user_id`),
  KEY `iml_portal_password_tokens_created_by_idx` (`created_by`),
  CONSTRAINT `iml_portal_password_tokens_portal_user_id_fkey`
    FOREIGN KEY (`portal_user_id`) REFERENCES `iml_portal_users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `iml_portal_password_tokens_created_by_fkey`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE NO ACTION
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
