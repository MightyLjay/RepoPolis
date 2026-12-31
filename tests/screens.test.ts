import assert from "node:assert/strict";
import { test } from "node:test";
import { openingWords } from "../lib/opening.ts";
import { purposesOf } from "../lib/purpose.ts";
import { onScreen } from "../lib/screens.ts";
import { mapOf, quickest } from "./helpers.ts";

/** What the list says about the first of these files. */
const says = async (files: Record<string, string>) => purposesOf(await mapOf(files)).get(Object.keys(files)[0])!.text;

test("a window or a screen says that it's one, in every language", async () => {
  const swing = "import javax.swing.*;\n";
  assert.equal(await says({ "src/AddBook.java": `${swing}public class AddBook extends JFrame {\n  public AddBook() {}\n}` }), "A window of the app: add book.");
  assert.equal(await says({ "src/LoginFrame.java": `${swing}public class LoginFrame\n    extends javax.swing.JFrame {\n  void login() {}\n}` }), "A window of the app: login.");
  assert.equal(await says({ "src/Shop.java": `${swing}public class Shop {\n  void addBook() { JFrame f = new JFrame("Shop"); }\n}` }), "A window of the app: shop. It can add book.");
  assert.equal(await says({ "Login.java": "public class Login extends AppCompatActivity {\n  protected void onCreate(Bundle b) {}\n  void saveItem() {}\n}" }), "A screen of the app: login. It can save item.");
  assert.equal(await says({ "app/MainActivity.kt": "class MainActivity : AppCompatActivity() {\n  fun showMenu() {}\n}" }), "The main screen of the app. It can show menu.");
  assert.equal(await says({ "OrderForm.cs": "public partial class OrderForm : Form\n{\n  void btnSaveOrder_Click() {}\n  void button1_Click() {}\n}" }), "A window of the app: order form. It can save order.");
  assert.equal(await says({ "Form1.cs": "public partial class Form1 : Form { }" }), "A window of the app.");
  assert.equal(await says({ "billing.py": "import tkinter as tk\nclass MainWindow(tk.Tk):\n    def print_bill(self):\n        pass\n" }), "A window of the app: billing. It can print bill.");
  assert.equal(await says({ "viewer.py": "from tkinter import *\nroot = Tk()\ndef open_image():\n    pass\n" }), "A window of the app: viewer. It can open image.");
  assert.equal(await says({ "lib/cart_screen.dart": "class CartScreen extends StatelessWidget {\n  Widget build(BuildContext context) => Text('');\n}" }), "A screen of the app: cart.");
  assert.equal(await says({ "lib/orders.dart": "class Orders extends StatelessWidget {\n  Widget build(BuildContext context) { return Scaffold(); }\n}" }), "A screen of the app: orders.");
  assert.equal(await says({ "HomeScreen.kt": "@Composable\nfun HomeScreen() { }" }), "A screen of the app: home.");
});

test("a part of a screen or a game says so too, and not what the tools call by themselves", async () => {
  assert.equal(await says({ "lib/product_card.dart": "class ProductCard extends StatelessWidget {\n  Widget build(BuildContext context) => Text('');\n}" }), "Draws a part of the screen: product card.");
  assert.equal(await says({ "Views/PollView.swift": "struct PollView: View {\n  var body: some View { Text(\"\") }\n}" }), "Draws a part of the screen: poll.");
  assert.equal(await says({ "Board.java": "import javax.swing.*;\npublic class Board extends JPanel {\n  public void paintComponent(Graphics g) {}\n  void drawPlayer() {}\n}" }), "Draws a part of the screen: board. It can draw player.");
  assert.equal(await says({ "tui/widgets.py": "class Clickable(tk.Frame):\n    pass\nclass Selectable(tk.Frame):\n    pass\n" }), "Draws parts of the screen: clickable and selectable.");
  assert.equal(await says({ "Assets/Snake.cs": "public class Snake : MonoBehaviour\n{\n  void Update() {}\n  void ResetState() {}\n}" }), "Controls a part of the game: snake. It can reset state.");
});

test("only what a class really says about itself counts", () => {
  const swing = "import javax.swing.*;\n";
  // The class with the file's own name comes before a small one inside it, and before one that only a comment or a text names.
  assert.equal(onScreen("Bill.java", "java", `${swing}public class Bill {\n  static class Row extends JPanel {}\n}`), undefined);
  assert.equal(onScreen("Bill.java", "java", `/*\npublic class Bill extends JFrame\n*/\npublic class Bill { String s = "new JFrame("; }`), undefined);
  assert.equal(onScreen("Bill.java", "java", `${swing}public class Bill extends VideoFrame {}`), undefined);
  // Only JavaFX has a window called Application, and only Java's own Frame is one.
  assert.equal(onScreen("Shop.java", "java", "import android.app.Application;\npublic class Shop extends Application {}"), undefined);
  assert.equal(onScreen("Shop.java", "java", "import javafx.application.Application;\npublic class Shop extends Application {}"), "window");
  // Flutter's own way in on Android shows nothing itself.
  assert.equal(onScreen("MainActivity.kt", "kotlin", "class MainActivity: FlutterActivity() {\n}"), undefined);
  assert.equal(onScreen("forms.py", "python", "class LoginForm(forms.Form):\n    pass\n"), undefined);
  assert.equal(onScreen("views.py", "python", "class IndexView(View):\n    pass\n"), undefined);
  assert.equal(onScreen("page.ts", "typescript", "class Page extends JFrame {}"), undefined);
});

test("what Android Studio and Eclipse write above a class isn't the author's description", () => {
  assert.equal(openingWords("LostFragment.java", "/**\n * A simple {@link Fragment} subclass.\n * Use the {@link LostFragment#newInstance} factory method to\n * create an instance of this fragment.\n */\npublic class LostFragment extends Fragment {}", []), undefined);
  assert.equal(openingWords("Order.java", "/**\n * The Class Order.\n */\npublic class Order {}", []), undefined);
  assert.equal(openingWords("Main.java", "/**\n * * @author Ana Cruz\n */\npublic class Main {}", []), undefined);
  assert.equal(openingWords("Order.java", "/**\n * The class that keeps every order.\n */\npublic class Order {}", []), "The class that keeps every order.");
});

test("finding windows and screens stays fast, whatever a file holds", () => {
  const pieces: [string, string][] = [
    ["java", "public "], ["java", "public class A "], ["java", "class A extends "], ["java", "class A<"], ["kotlin", "class A : "], ["kotlin", "class A(a: "], ["c_sharp", "partial class A : "],
    ["swift", "struct A: B, "], ["python", "class A(B, "], ["python", "= Tk"], ["dart", "class A extends "], ["java", "class A\n"], ["kotlin", "public\n"], ["swift", "@a "],
  ];
  for (const [language, piece] of pieces) {
    const text = `JFrame Widget View\n${piece.repeat(200_000 / piece.length)}`;
    assert.ok(quickest(400, () => () => onScreen("a.x", language, text)) < 400, `${language} ${piece}`);
  }
});
