import { useMutation } from '@tanstack/react-query';

// Connects a plain form to a request: fields are read from the form itself.
export function useForm(request, options) {
  const { mutate, ...mutation } = useMutation({ mutationFn: request, ...options });
  const onSubmit = (event) => {
    event.preventDefault();
    mutate(Object.fromEntries(new FormData(event.currentTarget)));
  };
  return { ...mutation, onSubmit };
}
