// Express de mentira só para testar os handlers: guarda as rotas e deixa o teste chamá-las.
export function Router() {
  const routes = [];
  const add = (method) => (path, ...handlers) => routes.push({ method, path, handlers });
  return { routes, get: add("GET"), put: add("PUT"), post: add("POST"), delete: add("DELETE"), patch: add("PATCH"), use() {} };
}
const express = { raw: () => (req, res, next) => (req.fakeRawError ? next(req.fakeRawError) : next()) };
express.Router = Router;
export default express;
