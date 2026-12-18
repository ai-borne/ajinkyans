export const share = {
  prompt: "Tell your batch about these photographs.",
  button: "Tell your batch",
  message: (count: number, batchYear: number | null) => {
    const what = count === 1 ? "a photograph" : `${count} photographs`;
    const where = batchYear == null ? "the Ajinkyans archive" : `the Ajinkyans archive for the ${batchYear} batch`;
    return `I added ${what} to ${where}. Members can see them here:`;
  },
} as const;
