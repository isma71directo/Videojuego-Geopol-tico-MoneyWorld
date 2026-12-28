/** Lo último que se ha mirado en Política › Sociedad: un grupo social o algo que preocupa. */
let clase: 'grupo' | 'tema' = 'grupo';
export const ponerClaseMirada = (cual: 'grupo' | 'tema'): void => void (clase = cual);
export const claseMirada = (): 'grupo' | 'tema' => clase;
