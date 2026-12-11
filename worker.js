import data from "./netproisv.json";

export default {
  fetch() {
    return Response.json(data);
  },
};
