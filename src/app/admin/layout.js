import AdminSidebar from "@/components/AdminSidebar";
import { getUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { AdminPermissionsProvider } from "@/components/AdminPermissionsProvider";

export default async function AdminLayout({ children }) {
  // 1. On récupère l'utilisateur brut
  const user = await getUser(); // <-- Utiliser getUser()

  // 2. S'il n'y a pas d'utilisateur du tout -> redirection vers la connexion
  if (!user) {
    redirect("/connexion");
  }

  // 3. S'il est connecté mais n'a PAS la permission d'accéder à l'admin
  if (!user.permissions || user.permissions.access_admin !== true) {
    return (
      <div style={styles.page}>
        <main style={{ ...styles.main, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 16 }}>Accès restreint 🛑</h1>
          <p style={{ color: "#57606a", marginBottom: 24 }}>
            Votre compte ne dispose pas des autorisations nécessaires pour accéder à cet espace.
          </p>
          <Link href="/" className="btn btn-primary">
            Retour à l'accueil
          </Link>
        </main>
      </div>
    );
  }
  
  // 4. Si tout est bon (connecté ET admin) -> On affiche l'interface normale
  return (
    <div style={styles.page}>
      <AdminSidebar permissions={user.permissions}/>
      <main style={styles.main}>
        <AdminPermissionsProvider permissions={user.permissions}>
          {children}
        </AdminPermissionsProvider>
      </main>
    </div>
  );
}

const styles = {
  page: { display: "flex", minHeight: "100vh", background: "#f7f8fa", position: "relative" },
  main: { flex: 1, padding: "32px 40px", overflow: "auto", width: "100%" },
};