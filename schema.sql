-- ═══════════════════════════════════════════════════════════
--  Schéma base de données – AAVC – Cie Les Imprévus
--  Compatible PostgreSQL 14+
--  Exécuter avec : psql -d theatre_db -f schema.sql
-- ═══════════════════════════════════════════════════════════

-- Le fichier est en UTF-8 : on force l'encodage du client pour que les accents
-- s'enregistrent correctement quel que soit le terminal (ex. Windows en WIN1252).
SET client_encoding = 'UTF8';

-- Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -- ─────────────────────────────────────────────────────────────
-- -- TABLE : admins
-- -- ─────────────────────────────────────────────────────────────
-- CREATE TABLE IF NOT EXISTS admins (
--   id         SERIAL PRIMARY KEY,
--   email      VARCHAR(255) UNIQUE NOT NULL,
--   password   VARCHAR(255) NOT NULL,  -- bcrypt hash
--   nom        VARCHAR(100) NOT NULL,
--   created_at TIMESTAMPTZ DEFAULT NOW()
-- );

-- ─────────────────────────────────────────────────────────────
-- TABLE : salles
-- Salles de spectacle paramétrables (onglet admin "Salle")
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS salles (
  id                    SERIAL PRIMARY KEY,
  nom                   VARCHAR(150) UNIQUE NOT NULL,
  placement_automatique BOOLEAN NOT NULL DEFAULT TRUE,  -- FALSE = placement libre (jauge seulement)
  nb_places_standard    INTEGER NOT NULL DEFAULT 0,
  nb_places_pmr         INTEGER NOT NULL DEFAULT 0,
  plan                  JSONB,                          -- paramètres du plan (placement automatique)
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  updated_at            TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE : spectacles
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS spectacles (
  id             SERIAL PRIMARY KEY,
  titre          VARCHAR(255) NOT NULL,
  synopsis       TEXT,
  date_heure     TIMESTAMPTZ NOT NULL,
  lieu           VARCHAR(255),
  salle_id       INTEGER REFERENCES salles(id),  -- salle où se joue le spectacle
  duree_minutes  INTEGER,
  distribution   TEXT,
  image_url      TEXT,                           -- première image (couverture des listes)
  images         JSONB NOT NULL DEFAULT '[]'::jsonb,  -- toutes les images (carrousel)
  tag            VARCHAR(100),
  prix_adulte    NUMERIC(8,2) NOT NULL DEFAULT 10.00,
  prix_reduit    NUMERIC(8,2) NOT NULL DEFAULT 8.00,
  prix_pmr       NUMERIC(8,2) NOT NULL DEFAULT 10.00,
  actif          BOOLEAN DEFAULT TRUE,
  created_at     TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE : actualites
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS actualites (
  id         SERIAL PRIMARY KEY,
  titre      VARCHAR(255) NOT NULL,
  contenu    TEXT NOT NULL,
  image_url  TEXT,                                -- première image (couverture des listes)
  images     JSONB NOT NULL DEFAULT '[]'::jsonb,  -- toutes les images (carrousel)
  publie_le  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  actif      BOOLEAN DEFAULT TRUE,
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE : places
-- Toutes les places de chaque salle (générées à la création de la salle)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS places (
  id          SERIAL PRIMARY KEY,
  salle_id    INTEGER NOT NULL REFERENCES salles(id) ON DELETE CASCADE,
  rang        CHAR(1) NOT NULL,          -- A, B, C, D, E, F, G(PMR)
  bloc        VARCHAR(10) NOT NULL,      -- gauche, central, droit, pmr (bloc_1.. si > 3 blocs ; libre = placement libre)
  numero      INTEGER NOT NULL,          -- 1 à 16 (ou 1 à 6 pour PMR)
  type_place  VARCHAR(10) NOT NULL DEFAULT 'standard',  -- standard | pmr
  coord_x     INTEGER,                   -- position px sur le plan
  coord_y     INTEGER,
  UNIQUE (salle_id, rang, numero)
);

-- ─────────────────────────────────────────────────────────────
-- TABLE : seances
-- Chaque séance correspond à une représentation d'un spectacle
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS seances (
  id            SERIAL PRIMARY KEY,
  spectacle_id  INTEGER NOT NULL REFERENCES spectacles(id) ON DELETE CASCADE,
  date_heure    TIMESTAMPTZ NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE : roles
-- Récupérations des roles utilisateur
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  nom VARCHAR(50) UNIQUE NOT NULL,     -- ex: 'admin' (pour le code)
  label VARCHAR(100) NOT NULL,         -- ex: 'Administrateur' (pour l'affichage UI)
  permissions JSONB NOT NULL DEFAULT '{
    "access_admin": false,
    "manage_spectacles": false,
    "manage_salle": false,
    "manage_actualites": false,
    "manage_reservations": false,
    "scan_tickets": false,
    "manage_users": false,
    "manage_roles": false,
    "manage_contacts": false,
    "manage_settings": false
  }'::jsonb
);

INSERT INTO roles (nom, label, permissions) VALUES
('admin', 'Administrateur', '{"access_admin": true, "manage_spectacles": true, "manage_salle": true, "manage_actualites": true, "manage_reservations": true, "scan_tickets": true, "manage_users": true, "manage_roles": true, "manage_contacts": true, "manage_settings": true}'),
('guichet', 'Guichet', '{"access_admin": true, "manage_spectacles": false, "manage_salle": false, "manage_actualites": false, "manage_reservations": true, "scan_tickets": true, "manage_users": false, "manage_roles": false, "manage_contacts": false, "manage_settings": false}'),
('user', 'Utilisateur', '{"access_admin": false, "manage_spectacles": false, "manage_salle": false, "manage_actualites": false, "manage_reservations": false, "scan_tickets": false, "manage_users": false, "manage_roles": false, "manage_contacts": false, "manage_settings": false}');

-- 1. On crée une fonction qui va chercher l'ID
CREATE OR REPLACE FUNCTION get_default_role_id() RETURNS INTEGER AS $$
  SELECT id FROM roles WHERE nom = 'user';
$$ LANGUAGE SQL;

-- ─────────────────────────────────────────────────────────────
-- TABLE : users
-- Récupérations des informations utilisateur
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id         SERIAL PRIMARY KEY,
  email      VARCHAR(255) UNIQUE NOT NULL,
  password   VARCHAR(255) NOT NULL,
  nom        VARCHAR(100) NOT NULL,
  prenom     VARCHAR(100) NOT NULL,
  telephone  VARCHAR(30)  NOT NULL,
  role_id    INTEGER NOT NULL DEFAULT get_default_role_id() REFERENCES roles(id),
  is_active  BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  admin_updated_at TIMESTAMPTZ,
  admin_updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE password_reset_tokens (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  VARCHAR(64) NOT NULL UNIQUE,
  expires_at  TIMESTAMP WITH TIME ZONE NOT NULL,
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE : reservations
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS reservations (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  spectacle_id     INTEGER NOT NULL REFERENCES spectacles(id) ON DELETE CASCADE,
  seance_id        INTEGER REFERENCES seances(id) ON DELETE CASCADE,
  user_id          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  client_nom       VARCHAR(100) NOT NULL,
  client_prenom    VARCHAR(100) NOT NULL,
  client_telephone VARCHAR(30),
  client_email     VARCHAR(255) NOT NULL,
  nb_adultes       INTEGER NOT NULL DEFAULT 0,
  nb_reduits       INTEGER NOT NULL DEFAULT 0,
  nb_pmr           INTEGER NOT NULL DEFAULT 0,
  montant_total    NUMERIC(8,2) NOT NULL,
  mode_reglement   VARCHAR(10), --especes | cb | cheque | offert (ventes guichet) | stripe (paiement en ligne)
  statut           VARCHAR(20) NOT NULL DEFAULT 'en_attente',
  -- statut : en_attente | payee | annulee | expiree
  stripe_session_id VARCHAR(500),
  stripe_payment_intent VARCHAR(500),
  stripe_refund_id VARCHAR(500),
  rembourse_le     TIMESTAMPTZ,
  cgv_acceptees    BOOLEAN DEFAULT FALSE,
  created_at       TIMESTAMPTZ DEFAULT NOW(),
  expires_at       TIMESTAMPTZ  -- blocage temporaire 10 minutes
);


-- ─────────────────────────────────────────────────────────────
-- TABLE : billets
-- Un billet = une place pour une réservation
-- ─────────────────────────────────────────────────────────────

-- Base déjà installée : ajoute les colonnes si elles n'existent pas
CREATE TABLE IF NOT EXISTS billets (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  place_id       INTEGER NOT NULL REFERENCES places(id),
  type_tarif     VARCHAR(10) NOT NULL,  -- adulte | reduit | pmr
  prix_unitaire  NUMERIC(8,2) NOT NULL,
  numero_libre   INTEGER,
  qr_code_data   TEXT,                  -- contenu encodé dans le QR
  scanne         BOOLEAN DEFAULT FALSE,
  scanne_le      TIMESTAMPTZ,
  scanne_par     INTEGER REFERENCES users(id) ON DELETE SET NULL,  -- utilisateur ayant scanné (PWA, permission scan_tickets)
  created_at     TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE : compteurs_placement_libre
-- Dernier numéro de billet attribué, par spectacle et par séance (salles en placement libre)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS compteurs_placement_libre (
  spectacle_id INTEGER NOT NULL REFERENCES spectacles(id) ON DELETE CASCADE,
  seance_id    INTEGER NOT NULL REFERENCES seances(id) ON DELETE CASCADE,
  dernier      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (spectacle_id, seance_id)
);

-- ─────────────────────────────────────────────────────────────
-- TABLE : places_reservees
-- Lien entre une réservation et ses places (pour le plan de salle)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS places_reservees (
  id             SERIAL PRIMARY KEY,
  place_id       INTEGER NOT NULL REFERENCES places(id),
  spectacle_id   INTEGER NOT NULL REFERENCES spectacles(id) ON DELETE CASCADE,
  reservation_id UUID REFERENCES reservations(id) ON DELETE SET NULL,
  statut         VARCHAR(15) NOT NULL DEFAULT 'libre',
  -- libre | temporaire | reservee | bloquee
  seance_id      INTEGER REFERENCES seances(id) ON DELETE CASCADE,
  expire_le      TIMESTAMPTZ,  -- pour le statut temporaire (10 min)
  UNIQUE (place_id, spectacle_id, seance_id)
);

-- ─────────────────────────────────────────────────────────────
-- TABLE : refresh_tokens
-- Stockage des tokens en base
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token VARCHAR(255) UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────────────────────────
-- TABLE : settings
-- Informations générales du site
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS settings (
  id         SERIAL PRIMARY KEY,
  type       VARCHAR(255) UNIQUE NOT NULL,
  valeur     TEXT
);


-- ─────────────────────────────────────────────────────────────
-- TABLE : tarifs
-- Récupérations tarifs de stripe
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tarifs (
    id SERIAL PRIMARY KEY,
    stripe_product_id VARCHAR(255) NOT NULL,
    stripe_price_id   VARCHAR(100) NOT NULL,
    nom               VARCHAR(100),
    montant_centimes  INTEGER,
    actif             BOOLEAN DEFAULT true,
    UNIQUE (stripe_product_id, stripe_price_id)
);


-- ─────────────────────────────────────────────────────────────
-- TABLE : contact_tickets 
-- Récupération des tickets de contact des utilisateurs
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS contact_tickets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  nom VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL,
  sujet VARCHAR(255) NOT NULL,
  statut VARCHAR(20) DEFAULT 'nouveau', -- 'nouveau', 'repondu', 'traite'
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);


-- ─────────────────────────────────────────────────────────────
-- TABLE : contact_messages 
-- Récupération des messages de contact des utilisateurs
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS contact_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ticket_id UUID REFERENCES contact_tickets(id) ON DELETE CASCADE,
  expediteur VARCHAR(10) NOT NULL,
  contenu TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────────────────────────
-- INDEX
-- ─────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_reservations_spectacle ON reservations(spectacle_id);
CREATE INDEX IF NOT EXISTS idx_seances_spectacle      ON seances(spectacle_id);
CREATE INDEX IF NOT EXISTS idx_seances_date           ON seances(date_heure ASC);
CREATE INDEX IF NOT EXISTS idx_reservations_statut    ON reservations(statut);
CREATE INDEX IF NOT EXISTS idx_reservations_email     ON reservations(client_email);
CREATE INDEX IF NOT EXISTS idx_billets_reservation    ON billets(reservation_id);
CREATE INDEX IF NOT EXISTS idx_places_reservees_spec  ON places_reservees(spectacle_id, statut);
CREATE INDEX IF NOT EXISTS idx_reservations_seance    ON reservations(seance_id);
CREATE INDEX IF NOT EXISTS idx_reservations_user      ON reservations(user_id);
CREATE INDEX IF NOT EXISTS idx_places_reservees_resa  ON places_reservees(reservation_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user    ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_contact_messages_ticket ON contact_messages(ticket_id);
CREATE INDEX IF NOT EXISTS idx_users_email            ON users(email);
CREATE INDEX IF NOT EXISTS idx_places_salle           ON places(salle_id);
CREATE INDEX IF NOT EXISTS idx_spectacles_salle       ON spectacles(salle_id);
CREATE INDEX IF NOT EXISTS idx_billets_scanne         ON billets(scanne);
CREATE INDEX IF NOT EXISTS idx_billets_scanne_par     ON billets(scanne_par);


-- Salle initiale : Grange Dimière
INSERT INTO salles (nom, placement_automatique, nb_places_standard, nb_places_pmr, plan)
VALUES ('Grange Dimière', TRUE, 96, 6,
        '{"rangs": 6, "blocs": [{"places": 5}, {"places": 6}, {"places": 5}], "rang_pmr": 6, "pmr": []}')
ON CONFLICT (nom) DO NOTHING;

-- ─────────────────────────────────────────────────────────────
-- DONNÉES INITIALES : places de la salle
-- 6 rangs × 16 places (5+6+5) + 1 rang PMR × 6 places
-- ─────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_rang CHAR(1);
  rangs CHAR(1)[] := ARRAY['A','B','C','D','E','F'];
  i INTEGER;
  bloc_name VARCHAR(10);
  coord_y_base INTEGER := 0;
  v_salle INTEGER := (SELECT id FROM salles WHERE nom = 'Grange Dimière');
BEGIN
  -- Rangs standard
  FOREACH v_rang IN ARRAY rangs LOOP
    coord_y_base := coord_y_base + 60;
    FOR i IN 1..16 LOOP
      IF i <= 5 THEN
        bloc_name := 'gauche';
      ELSIF i <= 11 THEN
        bloc_name := 'central';
      ELSE
        bloc_name := 'droit';
      END IF;

      INSERT INTO places (salle_id, rang, bloc, numero, type_place, coord_x, coord_y)
      VALUES (v_salle, v_rang, bloc_name, i, 'standard', i * 40, coord_y_base)
      ON CONFLICT (salle_id, rang, numero) DO NOTHING;
    END LOOP;
  END LOOP;

  -- Rang PMR (G)
  FOR i IN 1..6 LOOP
    INSERT INTO places (salle_id, rang, bloc, numero, type_place, coord_x, coord_y)
    VALUES (v_salle, 'G', 'pmr', i, 'pmr', i * 80, coord_y_base + 80)
    ON CONFLICT (salle_id, rang, numero) DO NOTHING;
  END LOOP;
END $$;

-- ─────────────────────────────────────────────────────────────
-- COMPTE ADMIN PAR DÉFAUT
-- Mot de passe : Admin2025! (bcrypt – change-le après installation)
-- ─────────────────────────────────────────────────────────────
INSERT INTO users (email, password, nom, prenom, telephone, role_id, is_active)
VALUES 
( 'admin@exemple.com', crypt('Admin2025!', gen_salt('bf', 12)), 'Administrateur', 'Test', '0000000000', (SELECT id FROM roles WHERE nom = 'admin'), true )
ON CONFLICT (email) DO NOTHING;


-- ─────────────────────────────────────────────────────────────
-- Données initiales settings
-- ─────────────────────────────────────────────────────────────
INSERT INTO settings (type, valeur)
VALUES 
( 'site_onglet', 'Association des arts vivants du Cambrésis - Cie Les Imprévus'),
( 'site_titre', 'Association des arts vivants du Cambrésis - Cie Les Imprévus' ),
( 'association_titre', 'Association des arts vivants du Cambrésis - Cie Les Imprévus'),
( 'association_texte', 'Lorem ipsum dolor sit amet, consectetur adipiscing elit'),
( 'contact_numero', '0647388400' ),
( 'contact_nom', 'Simon Lienard'),
( 'contact_mail', 'imprevus.billetterie@gmail.com' )
ON CONFLICT (type) DO NOTHING;

-- ─────────────────────────────────────────────────────────────
-- Données initiales tarifs
-- ─────────────────────────────────────────────────────────────
INSERT INTO tarifs (stripe_product_id, stripe_price_id, nom, montant_centimes, actif )
VALUES 
( 'prod_VIjKwM6N76pQU6', 'price_1UI7rcQnkcmhggf31zkGCb6l', 'prix_adulte', '1000', 't'),
( 'prod_VIjLMOtRWu00O6', 'price_1UI7t3Qnkcmhggf3rr5NzJtW', 'prix_PMR', '1000', 't'),
( 'prod_VIjLHzGrcP0woF', 'price_1UI7sPQnkcmhggf35T2NuZbL', 'prix_reduit', '800', 't')
ON CONFLICT (stripe_product_id, stripe_price_id) DO NOTHING;