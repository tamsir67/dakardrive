-- Connexion par identifiant (téléphone ou e-mail) + mot de passe, inscription libre et mot de passe oublié.
-- 1) Verrouillage temporaire d'un compte après des échecs répétés (anti force brute, en plus de la limite par IP).
ALTER TABLE users
  ADD COLUMN failed_login_count int NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
  ADD COLUMN locked_until timestamptz;

-- 2) Un code SMS ne sert qu'à l'usage pour lequel il a été demandé
--    (un code de connexion ne permet pas de réinitialiser un mot de passe, et inversement).
ALTER TABLE otp_codes
  ADD COLUMN purpose text NOT NULL DEFAULT 'login' CHECK (purpose IN ('login', 'register', 'reset'));
DROP INDEX otp_codes_target_idx;
CREATE INDEX otp_codes_target_idx ON otp_codes (target, purpose, created_at DESC);
