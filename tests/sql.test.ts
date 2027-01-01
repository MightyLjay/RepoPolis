// A program that keeps its data in a database says in its SQL which tables it writes in.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch, suggestQuestions } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { savesInProgram } from "../lib/sql.ts";
import { mapOf, quickest } from "./helpers.ts";

const asks = "How is data saved?";

test("SQL is found in the texts of a program, and not in its comments or on its buttons", () => {
  const basic = `' insert into nothing (a)\ncmd = New OleDbCommand("INSERT INTO [Book Details](Id) " & _\n  "VALUES (1)", con)\ncmd.ExecuteNonQuery()\n`;
  assert.deepEqual(savesInProgram("visual_basic", basic), { how: "adds to", tables: ["Book Details"] });
  const java = `// update books set x = 1\nst.executeUpdate("insert into student values('" + id + "')");\nString asks = "Don't delete from cart";\n`;
  assert.deepEqual(savesInProgram("java", java), { how: "adds to", tables: ["student"] });
  const sharp = `var add = new SqlCommand(@"\n  UPDATE dbo.Books\n  SET title = 1");\nvar rid = new SqlCommand("DELETE FROM [dbo].[Old Books] WHERE id = 1");\n`;
  assert.deepEqual(savesInProgram("c_sharp", sharp), { how: "changes", tables: ["Books", "Old Books"] });
  const python = `def add():\n    """Insert into nothing values."""\n    cursor.execute(\n        """INSERT INTO books (a) VALUES (1)""")\n    cursor.execute("delete from BOOKS")  # delete from users where 1\n`;
  assert.deepEqual(savesInProgram("python", python), { how: "changes", tables: ["books"] });
  assert.deepEqual(savesInProgram("typescript", "await db.query(`\n  INSERT INTO orders (id) VALUES ($1)`);\n"), { how: "adds to", tables: ["orders"] });

  assert.equal(savesInProgram("java", 'button.setText("Delete from favourites"); list.execute();'), undefined);
  assert.equal(savesInProgram("java", 'throw new Error("Cannot insert into list"); db.query("select 1");'), undefined);
  assert.deepEqual(savesInProgram("java", 'st.execute("Insert Into Books (title) Values (1)");'), { how: "adds to", tables: ["Books"] });
  assert.equal(savesInProgram("java", 'log("insert into the box");'), undefined, "nothing here asks a database");
  assert.equal(savesInProgram("java", 'st.execute("insert into años values (1)");'), undefined, "better nothing than half of a name");
  assert.equal(savesInProgram("markdown", "`insert into books values (1)` with execute"), undefined);
});

const library = {
  "Library/Library.vbproj": "<Project><PropertyGroup><RootNamespace>Library</RootNamespace></PropertyGroup></Project>\n",
  "Library/Connection.vb": "Imports System.Data.OleDb\nModule Connection\n  Public con As New OleDbConnection(\"books.accdb\")\nEnd Module\n",
  "Library/Form3.vb":
    "Imports System.Data.OleDb\nImports Library.My\nPublic Class Form3\n  Private Sub Button1_Click(sender As Object, e As EventArgs) Handles Button1.Click\n    Dim cmd As New OleDbCommand(\"INSERT INTO books (title) VALUES (1)\", con)\n    cmd.ExecuteNonQuery()\n  End Sub\nEnd Class\n",
  "Library/Form3.Designer.vb": "Partial Class Form3\n  Inherits System.Windows.Forms.Form\n  Private Sub InitializeComponent()\n  End Sub\nEnd Class\n",
  "Library/Form4.vb": "Public Class Form4\n  Private Sub Button1_Click(sender As Object, e As EventArgs) Handles Button1.Click\n    Me.Close()\n  End Sub\nEnd Class\n",
};

test("a window that's called Form3 says which table it writes in", async () => {
  const map = await mapOf(library), says = purposesOf(map);
  assert.equal(says.get("Library/Form3.vb")!.text, "A window of the app. It adds to the table books.");
  // The packages of others are on the map, and the project's own name isn't one of them.
  assert.deepEqual(map.files.find((f) => f.path === "Library/Form3.vb")!.external, ["System"]);
});

test("the answer about saving shows the files that write, in Visual Basic and C# too", async () => {
  const map = await mapOf(library), { stops } = answerBySearch(map, asks);
  assert.deepEqual(stops.map((s) => s.path).sort(), ["Library/Connection.vb", "Library/Form3.vb"]);
  assert.match(stops.find((s) => s.path.endsWith("Form3.vb"))!.caption, /^It adds to the table books\. /);
  assert.ok(suggestQuestions(map).includes(asks));
  assert.ok(answerBySearch(map, "How is a book added?").stops.some((s) => s.path === "Library/Form3.vb"), "the name of the table counts too");

  const shop = await mapOf({
    "DAL/StaffDAL.cs": "using System.Data.SqlClient;\nnamespace DAL {\n  public class StaffDAL {\n    public void Hire() { SqlDb.Exec(\"insert into Staff(Name) values (1)\"); }\n  }\n}\n",
    "DAL/SqlDb.cs": "using System.Data.SqlClient;\nnamespace DAL {\n  public class SqlDb {\n    public static void Exec(string text) { new SqlCommand(text).ExecuteNonQuery(); }\n  }\n}\n",
    "UI/MainForm.cs": "using System;\nnamespace UI {\n  public class MainForm { public void ShowData() {} }\n}\n",
  });
  assert.deepEqual(answerBySearch(shop, asks).stops.map((s) => s.path).sort(), ["DAL/SqlDb.cs", "DAL/StaffDAL.cs"]);
  assert.match(purposesOf(shop).get("DAL/StaffDAL.cs")!.text, /It adds to the table Staff\./);
});

test("a library that saves nothing doesn't get the question", async () => {
  const parts = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`lib/part${i}.js`, `exports.draw${i} = () => ${i};\n`]));
  const command = { ...parts, "lib/command.js": "exports.saveStateBeforeParse = () => 1;\nexports.saveOption = () => 2;\nexports.saveArgument = () => 3;\nexports.saveHelp = () => 4;\n" };
  assert.ok(!suggestQuestions(await mapOf(command)).includes(asks));
  assert.ok(suggestQuestions(await mapOf({ ...command, "lib/save-game.js": "exports.saveGame = () => 1;\nexports.saveLevel = () => 2;\n" })).includes(asks));
});

test("finding SQL stays quick with strange text", () => {
  const strange = ['"', "'''", "`\\", "/*", '@"', "insert ", "update a.", "delete ", ":\n", "[a", '"\\', "'\\", '"insert into [', '"update a', '"delete a '].map((piece) => `execute into x ${piece.repeat(20_000)}`);
  assert.ok(quickest(400, () => () => strange.map((text) => ["python", "java", "visual_basic"].map((language) => savesInProgram(language, text)))) < 400);
});
