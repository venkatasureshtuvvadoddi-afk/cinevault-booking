const movieModel = require("../models/movieModel");
const reReleaseModel = require("../models/reReleaseModel");
const { sendJson, readJsonBody, handleError } = require("./httpHelpers");

async function listMovies(req, res, url) {
  try {
    const date = url ? url.searchParams.get("date") || "" : "";
    const movies = await movieModel.getAllMovies(date || undefined);
    return sendJson(res, 200, { movies });
  } catch (err) {
    return handleError(res, err);
  }
}

async function createMovie(req, res) {
  try {
    const body = await readJsonBody(req);
    const { movie, alreadyExists } = await movieModel.addMovie(body);
    return sendJson(res, alreadyExists ? 200 : 201, { movie, alreadyExists });
  } catch (err) {
    return handleError(res, err);
  }
}

async function deleteMovie(req, res, pathname) {
  const movieId = decodeURIComponent(pathname.slice("/api/movies/".length).trim());
  try {
    const removed = await movieModel.removeMovie(movieId);
    return sendJson(res, 200, { removed });
  } catch (err) {
    return handleError(res, err);
  }
}

async function listTheaters(req, res) {
  try {
    const theaters = await movieModel.getTheaters();
    return sendJson(res, 200, { theaters });
  } catch (err) {
    return handleError(res, err);
  }
}

async function listSnacks(req, res) {
  try {
    const snacks = await movieModel.getSnacks();
    return sendJson(res, 200, { snacks });
  } catch (err) {
    return handleError(res, err);
  }
}

async function listRequests(req, res) {
  try {
    const requests = await movieModel.getMovieRequests();
    return sendJson(res, 200, { requests });
  } catch (err) {
    return handleError(res, err);
  }
}

async function createRequest(req, res) {
  try {
    const body = await readJsonBody(req);
    const result = await movieModel.addMovieRequest(body.title);
    return sendJson(res, result.created ? 201 : 200, {
      request: result.request,
      requests: result.requests,
    });
  } catch (err) {
    return handleError(res, err);
  }
}

async function listReReleases(req, res, url) {
  try {
    const date = url ? url.searchParams.get("date") || "" : "";
    const reReleases = await reReleaseModel.listReReleases(date || undefined);
    return sendJson(res, 200, { reReleases });
  } catch (err) {
    return handleError(res, err);
  }
}

async function createReRelease(req, res) {
  try {
    const body = await readJsonBody(req);
    const { movie, alreadyExists } = await reReleaseModel.addReRelease(body);
    return sendJson(res, alreadyExists ? 200 : 201, { movie, alreadyExists });
  } catch (err) {
    return handleError(res, err);
  }
}

async function selectReRelease(req, res, pathname) {
  const movieId = decodeURIComponent(
    pathname.slice("/api/re-releases/".length).replace(/\/select$/, "").trim()
  );
  try {
    const body = await readJsonBody(req);
    const movie = await reReleaseModel.setReReleaseSelected(movieId, body.selected);
    return sendJson(res, 200, { movie });
  } catch (err) {
    return handleError(res, err);
  }
}

async function clearReReleaseSelections(req, res) {
  try {
    const reReleases = await reReleaseModel.clearAllReReleaseSelections();
    return sendJson(res, 200, { reReleases });
  } catch (err) {
    return handleError(res, err);
  }
}

async function deleteReRelease(req, res, pathname) {
  const movieId = decodeURIComponent(pathname.slice("/api/re-releases/".length).trim());
  try {
    const removed = await reReleaseModel.removeReRelease(movieId);
    return sendJson(res, 200, { removed });
  } catch (err) {
    return handleError(res, err);
  }
}

module.exports = {
  listMovies,
  createMovie,
  deleteMovie,
  listTheaters,
  listSnacks,
  listRequests,
  createRequest,
  listReReleases,
  createReRelease,
  selectReRelease,
  clearReReleaseSelections,
  deleteReRelease,
};
