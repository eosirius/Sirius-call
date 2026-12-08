import Field from "./Field";

interface CodeFieldProps {
  /** O servidor só exige código se tiver ACCESS_CODE configurado. */
  required: boolean;
  value: string;
  onChange: (value: string) => void;
}

/** Campo do código de cadastro. Some quando o servidor não exige código. */
export default function CodeField({ required, value, onChange }: CodeFieldProps) {
  if (!required) return null;
  return (
    <Field
      id="access-code"
      label="Código de acesso"
      type="password"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      autoComplete="off"
      placeholder="Peça o código para quem criou o servidor"
    />
  );
}
