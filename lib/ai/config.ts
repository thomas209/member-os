// Configuracion del modulo de redes e IA. Todo se lee de variables de entorno
// para que local, testing y produccion puedan tener valores distintos.
//
//   FEATURE_SOCIAL=true          -> prende el modulo (apagado si falta)
//   ANTHROPIC_API_KEY=...        -> key del proveedor (solo servidor)
//   AI_MODEL=claude-sonnet-5-6   -> modelo a usar (opcional)
//   AI_MONTHLY_BUDGET_USD=10     -> tope de gasto mensual; al superarlo se corta
//   AI_PRICE_INPUT_PER_MTOK=2    -> USD por millon de tokens de entrada (para el tope)
//   AI_PRICE_OUTPUT_PER_MTOK=10  -> USD por millon de tokens de salida (para el tope)

export function isSocialEnabled(): boolean {
  return process.env.FEATURE_SOCIAL === "true";
}

function num(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

const DEFAULT_MODEL = "claude-sonnet-5-6";

// Modelos que Anthropic ya dio de baja (responden 404). Si quedo uno cargado en
// las variables de entorno, se ignora y se usa el modelo por defecto.
const RETIRED_MODELS = ["claude-sonnet-4-5"];

function envModel(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v && !RETIRED_MODELS.some((m) => v.startsWith(m)) ? v : undefined;
}

export const aiConfig = {
  get model() {
    return envModel("AI_MODEL") || envModel("ANTHROPIC_MODEL") || DEFAULT_MODEL;
  },
  get monthlyBudgetUsd() {
    return num("AI_MONTHLY_BUDGET_USD", 10);
  },
  get priceInputPerMTok() {
    return num("AI_PRICE_INPUT_PER_MTOK", 2);
  },
  get priceOutputPerMTok() {
    return num("AI_PRICE_OUTPUT_PER_MTOK", 10);
  },
};
