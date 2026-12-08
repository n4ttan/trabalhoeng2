CREATE TABLE IF NOT EXISTS encomendas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_condominio INT NOT NULL,
    id_morador INT NOT NULL,
    transportadora VARCHAR(120) NOT NULL,
    codigo_rastreio VARCHAR(120) NULL,
    descricao VARCHAR(255) NOT NULL,
    recebida_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status ENUM('AGUARDANDO_RETIRADA', 'RETIRADA') NOT NULL DEFAULT 'AGUARDANDO_RETIRADA',
    retirada_por VARCHAR(150) NULL,
    retirada_em DATETIME NULL,
    registrado_por INT NULL,
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_encomenda_condominio
        FOREIGN KEY (id_condominio) REFERENCES condominios(id) ON DELETE RESTRICT,
    CONSTRAINT fk_encomenda_morador
        FOREIGN KEY (id_morador) REFERENCES usuarios(id) ON DELETE RESTRICT,
    CONSTRAINT fk_encomenda_registrador
        FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE SET NULL,
    INDEX idx_encomenda_condominio_status (id_condominio, status, recebida_em),
    INDEX idx_encomenda_morador (id_morador, recebida_em)
) ENGINE=InnoDB;
