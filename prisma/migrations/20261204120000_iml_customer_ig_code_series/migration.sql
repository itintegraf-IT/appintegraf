-- AlterTable
ALTER TABLE `iml_customers`
  ADD COLUMN `ig_code_prefix` VARCHAR(10) NULL,
  ADD COLUMN `ig_code_mode` VARCHAR(20) NOT NULL DEFAULT 'integraf';
