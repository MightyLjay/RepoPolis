// What kind of job a file has, in the toolkits that most websites and apps are made with.
import assert from "node:assert/strict";
import { test } from "node:test";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf } from "./helpers.ts";

/** Every file here stands with the sentence that it should get. */
async function says(files: Record<string, [content: string, sentence: string | RegExp]>) {
  const all = purposesOf(await mapOf(Object.fromEntries(Object.entries(files).map(([path, [content]]) => [path, content]))));
  for (const [path, [, sentence]] of Object.entries(files)) {
    const text = all.get(path)!.text;
    if (typeof sentence === "string") assert.equal(text, sentence, path);
    else assert.match(text, sentence, path);
  }
}
const php = (uses: string, body: string) => `<?php\nnamespace App;\nuse Illuminate\\${uses};\n${body}\n`;

test("the files of a Laravel site say what their job is", () => says({
  "app/Http/Controllers/PostController.php": [php("Http\\Request", "class PostController extends Controller {\n  public function create() {}\n  public function store() {}\n}"), "Answers requests to the server: post. It can create and store."],
  "app/Http/Requests/StorePostRequest.php": [php("Foundation\\Http\\FormRequest", "class StorePostRequest extends FormRequest {\n  public function rules() { return []; }\n}"), "Says which input is allowed: store post."],
  "app/Http/Middleware/RoleMiddleware.php": [php("Http\\Request", "class RoleMiddleware {\n  public function handle($r, $next) { return $next($r); }\n}"), "Runs before a request is answered: role."],
  "app/Models/Comment.php": [php("Database\\Eloquent\\Model", "class Comment extends Model {\n  public function post() { return 1; }\n}"), "Describes what the data looks like: comment."],
  "app/Policies/PostPolicy.php": [php("Auth\\Access", "class PostPolicy {\n  public function update($u, $p) { return true; }\n}"), "Says who may do what: post."],
  "app/Providers/AppServiceProvider.php": [php("Support\\ServiceProvider", "class AppServiceProvider extends ServiceProvider {\n  public function boot() {}\n}"), "Sets up a part of the app when it starts."],
  "app/Jobs/SendInvoice.php": [php("Bus\\Queueable", "class SendInvoice {\n  public function handle() {}\n}"), "Work that's done in the background: send invoice."],
  "app/Console/Commands/CleanCartsCommand.php": [php("Console\\Command", "class CleanCartsCommand extends Command {\n  public function handle() {}\n}"), "A command to run in the terminal: clean carts."],
  "app/Exceptions/OutOfStockException.php": [php("Support\\Str", "class OutOfStockException extends \\Exception {}"), "An error that the code can report: out of stock."],
  "database/factories/PostFactory.php": [php("Database\\Eloquent\\Factories\\Factory", "class PostFactory extends Factory {\n  public function definition() { return []; }\n}"), "Makes sample data to try things out with: post."],
  "database/seeders/DatabaseSeeder.php": [php("Database\\Seeder", "class DatabaseSeeder extends Seeder {\n  public function run() {}\n}"), "Puts the first data in the database."],
}));

test("the classes of a Java website say what their job is", () => says({
  "src/shop/web/OrderController.java": ["package shop.web;\nimport org.springframework.stereotype.Controller;\n@Controller\npublic class OrderController {\n  public String deleteOrder() { return \"\"; }\n}\n", "Answers requests to the server: order. It can delete order."],
  "src/shop/repository/OrderRepository.java": ["package shop.repository;\nimport org.springframework.data.jpa.repository.JpaRepository;\npublic interface OrderRepository extends JpaRepository<Order, Long> {\n  Order findByName(String name);\n}\n", "Gets data from the database, and saves it: order. It can find by name."],
  "src/shop/dao/UserDao.java": ["package shop.dao;\npublic class UserDao {\n  public void saveUser() {}\n  public void deleteUser() {}\n}\n", "Gets data from the database, and saves it: user. It can save user and delete user."],
  "src/shop/User.java": ["package shop;\npublic class User {\n  private String name;\n  public User() {}\n  public String getName() { return name; }\n  public void setName(String n) { name = n; }\n  public String toString() { return name; }\n}\n", "Describes what the data looks like: user."],
  "src/shop/NoStockException.java": ["package shop;\npublic class NoStockException extends RuntimeException {\n  public NoStockException(String m) { super(m); }\n}\n", "An error that the code can report: no stock."],
}));

test("the classes of a website in C# say what their job is", () => says({
  "Shop/Controllers/CartController.cs": ["using Microsoft.AspNetCore.Mvc;\nnamespace Shop {\n  public class CartController : Controller {\n    public void Remove() {}\n  }\n}\n", "Answers requests to the server: cart. It can remove."],
  "Shop/Data/ApplicationDbContext.cs": ["using Microsoft.EntityFrameworkCore;\nnamespace Shop {\n  public class ApplicationDbContext : DbContext {\n    protected void OnModelCreating(int b) {}\n  }\n}\n", "Connects the code to the database."],
  "Shop/Models/CartViewModel.cs": ["namespace Shop {\n  public class CartViewModel {\n    public int Id { get; set; }\n  }\n}\n", "Describes what the data looks like: cart."],
  "Shop/Errors/ErrorHandlingMiddleware.cs": ["using Microsoft.AspNetCore.Http;\nnamespace Shop {\n  public class ErrorHandlingMiddleware {\n    public void Invoke() {}\n  }\n}\n", "Answers when something goes wrong with a request: error handling."],
  // This one only lies between the data.
  "Shop/Models/MockCartRepository.cs": ["namespace Shop {\n  public class MockCartRepository {\n    public int Id { get; set; }\n  }\n}\n", "The code for mock cart repository."],
}));

test("the files of a Django site say what they hold, and not that they're about \"meta\"", () => says({
  "shop/views.py": ["from django.shortcuts import render\n\ndef index(request):\n    return 1\n\nclass CartView:\n    def get(self):\n        return 2\n", "Answers when someone opens a page or sends a form: index and cart."],
  "shop/forms.py": ["from django import forms\n\nclass OrderForm(forms.Form):\n    class Meta:\n        fields = []\n", "Describes the forms that people fill in: order form."],
  "shop/admin.py": ["from django.contrib import admin\n\nclass OrderAdmin(admin.ModelAdmin):\n    class Meta:\n        x = 1\n", "Says what the site's admin pages show."],
  "shop/models.py": ["from django.db import models\n\nclass Order(models.Model):\n    class Meta:\n        ordering = []\n", "Describes what the data looks like: order."],
  "api/views.py": ["from rest_framework.views import APIView\n\nclass OrderView(APIView):\n    def get(self, request):\n        return 1\n", "Answers requests to the server: order."],
  "api/serializers.py": ["from rest_framework import serializers\n\nclass OrderSerializer(serializers.ModelSerializer):\n    class Meta:\n        fields = []\n", "Turns data into something that the server can send: order."],
}));

test("files of an Express and React project say their job, also when their functions have a name", () => says({
  "server/models/goal.js": ["export const x = 1;\n", /./],
  "server/controllers/goalController.js": ['import { x } from "../models/goal.js";\nexport const getGoals = () => x;\nexport const setGoal = () => x;\n', "Answers requests to the server: goal. It can get goals and set goal."],
  "server/middleware/authMiddleware.js": ['import jwt from "jsonwebtoken";\nexport const verifyToken = () => jwt.verify("", "");\n', "Runs before a request is answered: auth. It can verify token."],
  "server/middleware/errorMiddleware.js": ['import express from "express";\nexport const errorHandler = () => express;\n', /^Answers when something goes wrong with a request: error\./],
  "client/features/goalSlice.js": ['import { createSlice } from "@reduxjs/toolkit";\nexport const createGoal = () => createSlice;\n', "Keeps what the app remembers: goal. It can create goal."],
  // The same words, for something else.
  "client/components/PrivateRoute.js": ['import { Navigate } from "react-router-dom";\nexport function checkUser() { return Navigate; }\n', /^(?!Says which address)/],
  "client/hooks/useWaveController.js": ['import { x } from "../../server/models/goal.js";\nexport const useWaveController = () => x;\n', /^(?!Answers requests)/],
  "client/helpers/progressEventReducer.js": ["export const countProgress = () => 1;\n", /^(?!Keeps what)/],
}));

test("a class with such a name in another kind of program keeps its own sentence", () => says({
  "src/Circuit/Controller/CircuitController.cs": ["namespace Polly {\n  public class CircuitController {\n    public void Close() {}\n  }\n}\n", "The code for circuit controller. It can close."],
  "src/app/MainController.java": ["package app;\nimport javafx.fxml.FXML;\npublic class MainController {\n  public void openFile() {}\n}\n", /^(?!Answers requests)/],
  "src/app/Shape.java": ["package app;\npublic class Shape {\n  public int getX() { return 1; }\n  public void setX(int x) {}\n  public void rotateLeft() {}\n}\n", /^(?!Describes)/],
}));
