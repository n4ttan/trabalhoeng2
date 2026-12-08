-- Estrutura base incremental para Encomendas.
-- Execute apontando explicitamente para um banco de desenvolvimento aprovado:
-- mysql --database=morada_dev_local < 001_reconciliar_base_condominios.sql
-- Nao seleciona nem cria bancos, nao associa contas existentes e nao semeia dados.

-- A migration integra um esquema legado do projeto; nao cria a base de usuarios.
-- Falha antes de qualquer DDL quando usuarios ou pedidos_sindico nao existem.
SET @missing_base_table := (
    SELECT required_table.TABLE_NAME
    FROM (
        SELECT 'usuarios' AS TABLE_NAME
        UNION ALL SELECT 'pedidos_sindico'
    ) AS required_table
    LEFT JOIN information_schema.TABLES existing_table
      ON existing_table.TABLE_SCHEMA = DATABASE()
     AND existing_table.TABLE_NAME = required_table.TABLE_NAME
    WHERE existing_table.TABLE_NAME IS NULL
    ORDER BY required_table.TABLE_NAME
    LIMIT 1
);
SET @preflight_sql := IF(
    @missing_base_table IS NULL,
    'SELECT 1',
    CONCAT('SELECT 1 FROM `', @missing_base_table, '` LIMIT 0')
);
PREPARE preflight FROM @preflight_sql;
EXECUTE preflight;
DEALLOCATE PREPARE preflight;

SET @missing_legacy_column := (
    SELECT CONCAT(required_column.TABLE_NAME, '.', required_column.COLUMN_NAME)
    FROM (
        SELECT 'usuarios' AS TABLE_NAME, 'id' AS COLUMN_NAME
        UNION ALL SELECT 'usuarios', 'perfil'
        UNION ALL SELECT 'pedidos_sindico', 'id'
        UNION ALL SELECT 'pedidos_sindico', 'usuario_id'
        UNION ALL SELECT 'pedidos_sindico', 'deferido'
    ) AS required_column
    LEFT JOIN information_schema.COLUMNS existing_column
      ON existing_column.TABLE_SCHEMA = DATABASE()
     AND existing_column.TABLE_NAME = required_column.TABLE_NAME
     AND existing_column.COLUMN_NAME = required_column.COLUMN_NAME
    WHERE existing_column.COLUMN_NAME IS NULL
    LIMIT 1
);
SET @preflight_column_sql := IF(
    @missing_legacy_column IS NULL,
    'SELECT 1',
    'SELECT 1 FROM `__morada_missing_legacy_column__` LIMIT 0'
);
PREPARE preflight_column FROM @preflight_column_sql;
EXECUTE preflight_column;
DEALLOCATE PREPARE preflight_column;

-- Recusa estruturas legadas incompatíveis antes do primeiro DDL. IDs de FK
-- devem ser INT assinado e perfil deve ser um ENUM conhecido; a migration não
-- converte tipos nem descarta opções de perfil personalizadas.
SET @incompatible_legacy_column := (
    SELECT CONCAT(TABLE_NAME, '.', COLUMN_NAME, ':', COLUMN_TYPE)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND ((TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'id'
            AND (DATA_TYPE <> 'int' OR COLUMN_TYPE <> 'int'))
        OR (TABLE_NAME = 'pedidos_sindico' AND COLUMN_NAME IN ('id', 'usuario_id')
            AND (DATA_TYPE <> 'int' OR COLUMN_TYPE <> 'int'))
        OR (TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'perfil'
            AND COLUMN_TYPE NOT IN (
              "enum('ADMIN_PLATAFORMA','CANDIDATO','SINDICO','MORADOR')",
              "enum('ADMIN_PLATAFORMA','USUARIO','CANDIDATO','SINDICO','MORADOR','ADMIN')"
            )))
    LIMIT 1
);
SET @preflight_legacy_sql := IF(
    @incompatible_legacy_column IS NULL,
    'SELECT 1',
    'SELECT 1 FROM `__morada_incompatible_legacy_column__` LIMIT 0'
);
PREPARE preflight_legacy FROM @preflight_legacy_sql;
EXECUTE preflight_legacy;
DEALLOCATE PREPARE preflight_legacy;

-- Não reutiliza silenciosamente FK homônima com regra de exclusão diferente.
SET @wrong_delete_rule := (
    SELECT CONCAT(TABLE_NAME, '.', CONSTRAINT_NAME)
    FROM information_schema.REFERENTIAL_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND ((TABLE_NAME = 'blocos' AND CONSTRAINT_NAME = 'fk_bloco_condominio' AND DELETE_RULE <> 'RESTRICT')
        OR (TABLE_NAME = 'usuarios' AND CONSTRAINT_NAME = 'fk_usuario_condominio' AND DELETE_RULE <> 'RESTRICT')
        OR (TABLE_NAME = 'usuarios' AND CONSTRAINT_NAME = 'fk_usuario_bloco_condominio' AND DELETE_RULE <> 'RESTRICT')
        OR (TABLE_NAME = 'gestores_condominios' AND CONSTRAINT_NAME = 'fk_gestor_usuario' AND DELETE_RULE <> 'CASCADE')
        OR (TABLE_NAME = 'gestores_condominios' AND CONSTRAINT_NAME = 'fk_gestor_condominio' AND DELETE_RULE <> 'RESTRICT')
        OR (TABLE_NAME = 'gestores_condominios' AND CONSTRAINT_NAME = 'fk_gestor_bloco_condominio' AND DELETE_RULE <> 'RESTRICT')
        OR (TABLE_NAME = 'condominios' AND CONSTRAINT_NAME = 'fk_condominio_sindico' AND DELETE_RULE <> 'SET NULL')
        OR (TABLE_NAME = 'pedidos_sindico' AND CONSTRAINT_NAME = 'fk_pedido_condominio' AND DELETE_RULE <> 'RESTRICT'))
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

CREATE TABLE IF NOT EXISTS condominios (
    id INT NOT NULL AUTO_INCREMENT,
    nome VARCHAR(255) NOT NULL,
    numero_moradores INT NOT NULL DEFAULT 0,
    sindico_responsavel INT NULL,
    PRIMARY KEY (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS blocos (
    id INT NOT NULL AUTO_INCREMENT,
    nome VARCHAR(100) NOT NULL,
    id_condominio INT NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_blocos_id_condominio (id, id_condominio),
    UNIQUE KEY uq_blocos_nome_condominio (nome, id_condominio),
    CONSTRAINT fk_bloco_condominio
        FOREIGN KEY (id_condominio) REFERENCES condominios(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'blocos' AND INDEX_NAME = 'uq_blocos_id_condominio'),
    'ALTER TABLE blocos ADD UNIQUE KEY uq_blocos_id_condominio (id, id_condominio)', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'blocos' AND CONSTRAINT_NAME = 'fk_bloco_condominio'),
    'ALTER TABLE blocos ADD CONSTRAINT fk_bloco_condominio FOREIGN KEY (id_condominio) REFERENCES condominios(id) ON DELETE RESTRICT', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'id_condominio'),
    'ALTER TABLE usuarios ADD COLUMN id_condominio INT NULL', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'id_bloco'),
    'ALTER TABLE usuarios ADD COLUMN id_bloco INT NULL', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'bloco'),
    'ALTER TABLE usuarios ADD COLUMN bloco VARCHAR(100) NULL', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'tentativas_validacao'),
    'ALTER TABLE usuarios ADD COLUMN tentativas_validacao INT NOT NULL DEFAULT 0', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Preserva os valores atuais e acrescenta somente perfis ainda usados pelo projeto.
ALTER TABLE usuarios
    MODIFY COLUMN perfil ENUM('ADMIN_PLATAFORMA', 'USUARIO', 'CANDIDATO', 'SINDICO', 'MORADOR', 'ADMIN') NOT NULL;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pedidos_sindico' AND COLUMN_NAME = 'condominio_id'),
    'ALTER TABLE pedidos_sindico ADD COLUMN condominio_id INT NULL', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Índices necessários às FKs compostas, adicionados sem preencher vínculos antigos.
SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'blocos' AND INDEX_NAME = 'uq_blocos_id_condominio'),
    'ALTER TABLE blocos ADD UNIQUE KEY uq_blocos_id_condominio (id, id_condominio)', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND INDEX_NAME = 'uq_usuarios_id_condominio'),
    'ALTER TABLE usuarios ADD UNIQUE KEY uq_usuarios_id_condominio (id, id_condominio)', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS gestores_condominios (
    id INT NOT NULL AUTO_INCREMENT,
    usuario_id INT NOT NULL,
    condominio_id INT NOT NULL,
    bloco_id INT NULL,
    PRIMARY KEY (id),
    KEY idx_gestores_usuario (usuario_id),
    KEY idx_gestores_condominio (condominio_id),
    KEY idx_gestores_bloco_condominio (bloco_id, condominio_id),
    CONSTRAINT fk_gestor_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    CONSTRAINT fk_gestor_condominio FOREIGN KEY (condominio_id) REFERENCES condominios(id) ON DELETE RESTRICT,
    CONSTRAINT fk_gestor_bloco_condominio FOREIGN KEY (bloco_id, condominio_id)
        REFERENCES blocos(id, id_condominio) ON DELETE RESTRICT
) ENGINE=InnoDB;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'gestores_condominios' AND CONSTRAINT_NAME = 'fk_gestor_usuario'),
    'ALTER TABLE gestores_condominios ADD CONSTRAINT fk_gestor_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'gestores_condominios' AND CONSTRAINT_NAME = 'fk_gestor_condominio'),
    'ALTER TABLE gestores_condominios ADD CONSTRAINT fk_gestor_condominio FOREIGN KEY (condominio_id) REFERENCES condominios(id) ON DELETE RESTRICT', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'gestores_condominios' AND CONSTRAINT_NAME = 'fk_gestor_bloco_condominio'),
    'ALTER TABLE gestores_condominios ADD CONSTRAINT fk_gestor_bloco_condominio FOREIGN KEY (bloco_id, condominio_id) REFERENCES blocos(id, id_condominio) ON DELETE RESTRICT', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND CONSTRAINT_NAME = 'fk_usuario_condominio'),
    'ALTER TABLE usuarios ADD CONSTRAINT fk_usuario_condominio FOREIGN KEY (id_condominio) REFERENCES condominios(id) ON DELETE RESTRICT', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND CONSTRAINT_NAME = 'fk_usuario_bloco_condominio'),
    'ALTER TABLE usuarios ADD CONSTRAINT fk_usuario_bloco_condominio FOREIGN KEY (id_bloco, id_condominio) REFERENCES blocos(id, id_condominio) ON DELETE RESTRICT', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'condominios' AND CONSTRAINT_NAME = 'fk_condominio_sindico'),
    'ALTER TABLE condominios ADD CONSTRAINT fk_condominio_sindico FOREIGN KEY (sindico_responsavel) REFERENCES usuarios(id) ON DELETE SET NULL', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
    NOT EXISTS (SELECT 1 FROM information_schema.KEY_COLUMN_USAGE WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'pedidos_sindico' AND CONSTRAINT_NAME = 'fk_pedido_condominio'),
    'ALTER TABLE pedidos_sindico ADD CONSTRAINT fk_pedido_condominio FOREIGN KEY (condominio_id) REFERENCES condominios(id) ON DELETE RESTRICT', 'SELECT 1'
);
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
