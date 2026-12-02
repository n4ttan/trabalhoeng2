USE condominio;

CREATE TABLE IF NOT EXISTS pets (

    id INT AUTO_INCREMENT PRIMARY KEY,

    usuario_id INT NOT NULL,

    nome VARCHAR(120) NOT NULL,

    especie VARCHAR(80) NOT NULL,

    raca VARCHAR(100) NULL,

    porte VARCHAR(30) NOT NULL,

    CONSTRAINT fk_pets_usuario
        FOREIGN KEY (usuario_id)
        REFERENCES usuarios(id)
        ON DELETE CASCADE

) ENGINE=InnoDB;


CREATE TABLE IF NOT EXISTS veiculos (

    id INT AUTO_INCREMENT PRIMARY KEY,

    usuario_id INT NOT NULL,

    marca VARCHAR(100) NOT NULL,

    modelo VARCHAR(100) NOT NULL,

    cor VARCHAR(50) NOT NULL,

    placa VARCHAR(10) NOT NULL,

    CONSTRAINT fk_veiculos_usuario
        FOREIGN KEY (usuario_id)
        REFERENCES usuarios(id)
        ON DELETE CASCADE

) ENGINE=InnoDB;