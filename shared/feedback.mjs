export const maxImages = 3;
export const imageBytes = 320 * 1024;
export const maxFeedbackBody =
  maxImages * (4 * Math.ceil(imageBytes / 3) + 40) + 12000;
