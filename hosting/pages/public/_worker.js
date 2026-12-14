export default {
  fetch(request, env) {
    return env.CLEAR_SKIES.fetch(request);
  },
};
