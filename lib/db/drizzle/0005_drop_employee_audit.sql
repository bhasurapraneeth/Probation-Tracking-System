--> Preserve existing employee change history (all legacy rows were field updates).
INSERT INTO `audit_log` (`id`, `entity_type`, `entity_id`, `entity_label`, `action`, `field`, `old_value`, `new_value`, `changed_by`, `changed_by_name`, `changed_at`)
SELECT `ea`.`id`, 'employee', `ea`.`employee_id`, `e`.`emp_name`, 'update', `ea`.`field`, `ea`.`old_value`, `ea`.`new_value`, `ea`.`changed_by`, `ea`.`changed_by_name`, `ea`.`changed_at`
FROM `employee_audit` `ea` LEFT JOIN `employees` `e` ON `e`.`id` = `ea`.`employee_id`;
--> statement-breakpoint
DROP TABLE `employee_audit`;