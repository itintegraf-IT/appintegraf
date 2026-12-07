-- Majetek, vlna 3: inventura v2 (inventarizace po skupinách, relace místností, schválení se snapshotem).
-- Jen přidání tabulek, sloupců, indexů a cizích klíčů; idempotentní (přeskočí, co už existuje) —
-- bezpečné i po ručním spuštění. Funguje na MySQL 8 i MariaDB 10.11 (žádné ADD COLUMN IF NOT EXISTS).

-- 1) Inventarizace (kampaň k rozhodnému dni) -------------------------------------------------

CREATE TABLE IF NOT EXISTS `equipment_inventory_campaigns` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(200) NOT NULL,
  `as_of_date` DATE NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'draft',
  `manager_user_id` INT NOT NULL,
  `started_at` TIMESTAMP NULL DEFAULT NULL,
  `closed_at` TIMESTAMP NULL DEFAULT NULL,
  `notes` TEXT NULL,
  `created_by` INT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_eq_inv_campaigns_status` (`status`),
  INDEX `idx_eq_inv_campaigns_manager` (`manager_user_id`),
  INDEX `idx_eq_inv_campaigns_created` (`created_by`),
  CONSTRAINT `equipment_inv_campaigns_manager_fk`
    FOREIGN KEY (`manager_user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT `equipment_inv_campaigns_user_fk`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE NO ACTION
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2) Nové sloupce equipment_inventories ------------------------------------------------------

SET @add_inv_campaign := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventories` ADD COLUMN `campaign_id` INT NULL DEFAULT NULL AFTER `scope_id`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventories'
    AND COLUMN_NAME = 'campaign_id'
);
PREPARE stmt FROM @add_inv_campaign;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_inv_assigned := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventories` ADD COLUMN `assigned_user_id` INT NULL DEFAULT NULL AFTER `campaign_id`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventories'
    AND COLUMN_NAME = 'assigned_user_id'
);
PREPARE stmt FROM @add_inv_assigned;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_inv_method := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventories` ADD COLUMN `method` VARCHAR(20) NOT NULL DEFAULT ''scan'' AFTER `assigned_user_id`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventories'
    AND COLUMN_NAME = 'method'
);
PREPARE stmt FROM @add_inv_method;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_inv_submitted_at := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventories` ADD COLUMN `submitted_at` TIMESTAMP NULL DEFAULT NULL AFTER `completed_at`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventories'
    AND COLUMN_NAME = 'submitted_at'
);
PREPARE stmt FROM @add_inv_submitted_at;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_inv_submitted_by := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventories` ADD COLUMN `submitted_by` INT NULL DEFAULT NULL AFTER `submitted_at`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventories'
    AND COLUMN_NAME = 'submitted_by'
);
PREPARE stmt FROM @add_inv_submitted_by;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_inv_approved_at := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventories` ADD COLUMN `approved_at` TIMESTAMP NULL DEFAULT NULL AFTER `submitted_by`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventories'
    AND COLUMN_NAME = 'approved_at'
);
PREPARE stmt FROM @add_inv_approved_at;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_inv_approved_by := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventories` ADD COLUMN `approved_by` INT NULL DEFAULT NULL AFTER `approved_at`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventories'
    AND COLUMN_NAME = 'approved_by'
);
PREPARE stmt FROM @add_inv_approved_by;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_inv_returned_note := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventories` ADD COLUMN `returned_note` VARCHAR(500) NULL DEFAULT NULL AFTER `approved_by`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventories'
    AND COLUMN_NAME = 'returned_note'
);
PREPARE stmt FROM @add_inv_returned_note;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_inv_campaign_idx := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventories` ADD INDEX `idx_eq_inv_campaign` (`campaign_id`)',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventories'
    AND INDEX_NAME = 'idx_eq_inv_campaign'
);
PREPARE stmt FROM @add_inv_campaign_idx;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_inv_assigned_idx := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventories` ADD INDEX `idx_eq_inv_assigned` (`assigned_user_id`)',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventories'
    AND INDEX_NAME = 'idx_eq_inv_assigned'
);
PREPARE stmt FROM @add_inv_assigned_idx;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_inv_campaign_fk := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventories` ADD CONSTRAINT `equipment_inventories_campaign_fk` FOREIGN KEY (`campaign_id`) REFERENCES `equipment_inventory_campaigns` (`id`) ON DELETE RESTRICT ON UPDATE NO ACTION',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventories'
    AND CONSTRAINT_NAME = 'equipment_inventories_campaign_fk'
    AND CONSTRAINT_TYPE = 'FOREIGN KEY'
);
PREPARE stmt FROM @add_inv_campaign_fk;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_inv_assigned_fk := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventories` ADD CONSTRAINT `equipment_inventories_assigned_fk` FOREIGN KEY (`assigned_user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE NO ACTION',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventories'
    AND CONSTRAINT_NAME = 'equipment_inventories_assigned_fk'
    AND CONSTRAINT_TYPE = 'FOREIGN KEY'
);
PREPARE stmt FROM @add_inv_assigned_fk;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 3) Relace místnosti (otevřená místnost při skenování) --------------------------------------

CREATE TABLE IF NOT EXISTS `equipment_inventory_room_sessions` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `inventory_id` INT NOT NULL,
  `room_id` INT NOT NULL,
  `opened_by` INT NOT NULL,
  `opened_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `closed_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  INDEX `idx_eq_inv_sessions_open` (`inventory_id`, `closed_at`),
  INDEX `idx_eq_inv_sessions_room` (`room_id`),
  INDEX `idx_eq_inv_sessions_user` (`opened_by`),
  CONSTRAINT `equipment_inv_sessions_inv_fk`
    FOREIGN KEY (`inventory_id`) REFERENCES `equipment_inventories` (`id`) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT `equipment_inv_sessions_room_fk`
    FOREIGN KEY (`room_id`) REFERENCES `equipment_rooms` (`id`) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT `equipment_inv_sessions_user_fk`
    FOREIGN KEY (`opened_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE NO ACTION
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4) Nové sloupce equipment_inventory_lines --------------------------------------------------

SET @add_line_expected_qty := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventory_lines` ADD COLUMN `expected_qty` INT NULL DEFAULT NULL AFTER `line_status`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventory_lines'
    AND COLUMN_NAME = 'expected_qty'
);
PREPARE stmt FROM @add_line_expected_qty;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_line_counted_qty := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventory_lines` ADD COLUMN `counted_qty` INT NULL DEFAULT NULL AFTER `expected_qty`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventory_lines'
    AND COLUMN_NAME = 'counted_qty'
);
PREPARE stmt FROM @add_line_counted_qty;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_line_found_room := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventory_lines` ADD COLUMN `found_room_id` INT NULL DEFAULT NULL AFTER `expected_room_id`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventory_lines'
    AND COLUMN_NAME = 'found_room_id'
);
PREPARE stmt FROM @add_line_found_room;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_line_found_method := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventory_lines` ADD COLUMN `found_method` VARCHAR(20) NULL DEFAULT NULL AFTER `found_room_id`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventory_lines'
    AND COLUMN_NAME = 'found_method'
);
PREPARE stmt FROM @add_line_found_method;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_line_explanation := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventory_lines` ADD COLUMN `explanation` VARCHAR(500) NULL DEFAULT NULL AFTER `notes`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventory_lines'
    AND COLUMN_NAME = 'explanation'
);
PREPARE stmt FROM @add_line_explanation;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_line_proposed_action := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventory_lines` ADD COLUMN `proposed_action` VARCHAR(20) NULL DEFAULT NULL AFTER `explanation`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventory_lines'
    AND COLUMN_NAME = 'proposed_action'
);
PREPARE stmt FROM @add_line_proposed_action;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_line_snapshot := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventory_lines` ADD COLUMN `snapshot` JSON NULL DEFAULT NULL AFTER `proposed_action`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventory_lines'
    AND COLUMN_NAME = 'snapshot'
);
PREPARE stmt FROM @add_line_snapshot;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_line_found_room_idx := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventory_lines` ADD INDEX `idx_eq_inv_lines_found_room` (`found_room_id`)',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventory_lines'
    AND INDEX_NAME = 'idx_eq_inv_lines_found_room'
);
PREPARE stmt FROM @add_line_found_room_idx;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_line_found_room_fk := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_inventory_lines` ADD CONSTRAINT `equipment_inv_lines_found_room_fk` FOREIGN KEY (`found_room_id`) REFERENCES `equipment_rooms` (`id`) ON DELETE SET NULL ON UPDATE NO ACTION',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_inventory_lines'
    AND CONSTRAINT_NAME = 'equipment_inv_lines_found_room_fk'
    AND CONSTRAINT_TYPE = 'FOREIGN KEY'
);
PREPARE stmt FROM @add_line_found_room_fk;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
