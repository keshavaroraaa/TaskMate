const request = require("supertest");
const mongoose = require("mongoose");
const app = require("../src/app");
const { connectDB } = require("../src/config/db");

let n = 0;
const uniqueEmail = () => `user${Date.now()}_${n++}@example.com`;
const PASSWORD = "Passw0rd!x";

async function setup() {
  await connectDB();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init())); // build unique indexes before tests
}
async function teardown() {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
async function register(overrides = {}) {
  const body = { name: "Test User", email: uniqueEmail(), password: PASSWORD, ...overrides };
  const res = await request(app).post("/api/auth/register").send(body);
  return { res, body, token: res.body?.data?.token, user: res.body?.data?.user };
}
const authed = (token) => ({ Authorization: `Bearer ${token}` });
const mkTask = (token, body = {}) => request(app).post("/api/tasks").set(authed(token)).send({ title: "Write report", ...body });

module.exports = { request, app, setup, teardown, register, authed, mkTask, PASSWORD, uniqueEmail };
