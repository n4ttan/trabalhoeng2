-- Reforça no banco que o destinatário pertence ao mesmo condomínio da encomenda.
-- Executar depois de database/10_encomendas.sql e do vínculo usuarios.id_condominio.
-- Não atualiza usuários nem encomendas; incompatibilidades existentes fazem a FK falhar.
-- Execute apontando explicitamente para o banco aprovado; nao seleciona banco.

-- If an earlier attempt left incompatible delete rules, stop before changing indexes.
SET @wrong_delete_rule := (
    SELECT CONSTRAINT_NAME
    FROM information_schema.REFERENTIAL_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND ((CONSTRAINT_NAME = 'fk_encomenda_condominio' AND DELETE_RULE <> 'RESTRICT')
        OR (CONSTRAINT_NAME = 'fk_encomenda_morador' AND DELETE_RULE <> 'RESTRICT')
        OR (CONSTRAINT_NAME = 'fk_encomenda_registrador' AND DELETE_RULE <> 'SET NULL')
        OR (CONSTRAINT_NAME = 'fk_encomenda_morador_condominio' AND DELETE_RULE <> 'RESTRICT'))
    LIMIT 1
);
SET @preflight_fk_sql := IF(
    @wrong_delete_rule IS NULL,
    'SELECT 1',
    'SELECT 1 FROM `__morada_incompatible_fk_delete_rule__` LIMIT 0'
);
PREPARE preflight_fk FROM @preflight_fk_sql;
EXECUTE preflight_fk;
DEALLOCATE PREPARE preflight_fk;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios'
                  AND INDEX_NAME = 'uq_usuarios_id_condominio'),
    'ALTER TABLE usuarios ADD UNIQUE KEY uq_usuarios_id_condominio (id, id_condominio)',
    'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'encomendas'
                  AND INDEX_NAME = 'idx_encomendas_morador_condominio'),
    'ALTER TABLE encomendas ADD INDEX idx_encomendas_morador_condominio (id_morador, id_condominio)',
    'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS
                WHERE CONSTRAINT_SCHEMA = DATABASE()
                  AND CONSTRAINT_NAME = 'fk_encomenda_morador_condominio'),
    'ALTER TABLE encomendas ADD CONSTRAINT fk_encomenda_morador_condominio FOREIGN KEY (id_morador, id_condominio) REFERENCES usuarios(id, id_condominio) ON DELETE RESTRICT',
    'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
