"use client";
import ReactQuill, { Quill } from "react-quill-new";
import "react-quill-new/dist/quill.snow.css";
import ResizeModule from "@botom/quill-resize-module";

Quill.register("modules/resize", ResizeModule);

export default function RichTextEditor({ value, onChange }) {
  const quillModules = {
    toolbar: [
      [{ header: [2, 3, 4, false] }],
      ["bold", "italic", "underline", "strike"],
      [{ align: [] }], 
      [{ list: "ordered" }, { list: "bullet" }],
      ["link", "image"],
      ["clean"],
    ],
    resize: {
      modules: ["Resize", "DisplaySize", "Toolbar"],
    },
  };

  return (
    <ReactQuill
      theme="snow"
      value={value}
      // HTML « sémantique » (vrais <ul>/<ol>) : le HTML interne de Quill 2 marque les listes avec data-list,
      // attribut que le nettoyage serveur supprime (les puces deviendraient des numéros).
      onChange={(contenu, delta, source, editor) => onChange(editor.getSemanticHTML())}
      modules={quillModules}
      style={{ height: "100%", backgroundColor: "#fff" }} 
    />
  );
}
