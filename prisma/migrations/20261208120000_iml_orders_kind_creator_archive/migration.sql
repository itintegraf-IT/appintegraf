-- AlterTable
ALTER TABLE `iml_orders`
  ADD COLUMN `document_kind` VARCHAR(20) NOT NULL DEFAULT 'zakazka',
  ADD COLUMN `created_by` INTEGER NULL,
  ADD COLUMN `archived_at` DATETIME(0) NULL;

-- CreateIndex
CREATE INDEX `iml_orders_document_kind_idx` ON `iml_orders`(`document_kind`);
CREATE INDEX `iml_orders_created_by_idx` ON `iml_orders`(`created_by`);
CREATE INDEX `iml_orders_archived_at_idx` ON `iml_orders`(`archived_at`);

-- AddForeignKey
ALTER TABLE `iml_orders`
  ADD CONSTRAINT `iml_orders_created_by_fkey`
  FOREIGN KEY (`created_by`) REFERENCES `users`(`id`)
  ON DELETE SET NULL ON UPDATE NO ACTION;
