-- Recria somente as estruturas ausentes que database/2_schema.sql declara
-- sem migration própria. Não altera nem preenche tabelas existentes.
USE condominio;

CREATE TABLE IF NOT EXISTS reservas_churrasqueira (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    id_condominio INT NOT NULL,
    data_reserva VARCHAR(255) NOT NULL,
    horario_inicio VARCHAR(255) NOT NULL,
    horario_fim VARCHAR(255) NOT NULL,
    status ENUM('PENDENTE', 'CONFIRMADA', 'CANCELADA') NOT NULL DEFAULT 'CONFIRMADA'
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reunioes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_condominio INT NOT NULL,
    titulo VARCHAR(255) NOT NULL,
    pauta VARCHAR(255) NOT NULL,
    data_hora VARCHAR(255) NOT NULL,
    local_link VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reservas_salao (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    id_condominio INT NOT NULL,
    data_reserva VARCHAR(255) NOT NULL,
    horario_inicio VARCHAR(255) NOT NULL,
    horario_fim VARCHAR(255) NOT NULL,
    status ENUM('PENDENTE', 'CONFIRMADA', 'CANCELADA') NOT NULL DEFAULT 'CONFIRMADA'
) ENGINE=InnoDB;
