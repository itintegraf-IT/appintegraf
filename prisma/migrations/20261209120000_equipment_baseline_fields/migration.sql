-- Majetek, vlna 1 (převzetí stavu): datum zařazení, středisko, účet, doklad k vyřazení a původ záznamu položky.
-- Jen přidání sloupců; idempotentní (přeskočí, co už existuje) — bezpečné i po ručním spuštění.

SET @add_item_in_service_date := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_items` ADD COLUMN `in_service_date` DATE NULL DEFAULT NULL AFTER `purchase_date`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_items'
    AND COLUMN_NAME = 'in_service_date'
);
PREPARE stmt FROM @add_item_in_service_date;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_item_cost_center := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_items` ADD COLUMN `cost_center` VARCHAR(10) NULL DEFAULT NULL AFTER `invoice_number`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_items'
    AND COLUMN_NAME = 'cost_center'
);
PREPARE stmt FROM @add_item_cost_center;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_item_gl_account := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_items` ADD COLUMN `gl_account` VARCHAR(10) NULL DEFAULT NULL AFTER `cost_center`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_items'
    AND COLUMN_NAME = 'gl_account'
);
PREPARE stmt FROM @add_item_gl_account;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_item_disposal_document := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_items` ADD COLUMN `disposal_document` VARCHAR(255) NULL DEFAULT NULL AFTER `disposal_reason`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_items'
    AND COLUMN_NAME = 'disposal_document'
);
PREPARE stmt FROM @add_item_disposal_document;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @add_item_origin_note := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE `equipment_items` ADD COLUMN `origin_note` TEXT NULL DEFAULT NULL AFTER `notes`',
    'SELECT 1'
  )
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'equipment_items'
    AND COLUMN_NAME = 'origin_note'
);
PREPARE stmt FROM @add_item_origin_note;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
