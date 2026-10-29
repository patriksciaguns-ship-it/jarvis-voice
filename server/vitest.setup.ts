// Importing config runs its dotenv logic: non-empty .env values override the
// shell env (a stale exported ANTHROPIC_API_KEY must not shadow the real key).
import './src/config';
