-- MAC adresa u ručního přidělení IP
SET NAMES utf8mb4;

ALTER TABLE `it_network_ips`
  ADD COLUMN `mac_address` VARCHAR(17) NULL AFTER `label`;
