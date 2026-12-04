<?php
/**
 * Tiny user list: shows how to talk to MySQL safely from PHP.
 *  - PDO with exceptions
 *  - prepared statements (no SQL injection)
 *  - htmlspecialchars on output (no XSS)
 *  - Post/Redirect/Get (no duplicate inserts on refresh)
 */
declare(strict_types=1);

$dsn = sprintf('mysql:host=%s;dbname=%s;charset=utf8mb4', getenv('DB_HOST'), getenv('DB_NAME'));

try {
    $pdo = new PDO($dsn, getenv('DB_USER'), getenv('DB_PASSWORD'), [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
} catch (PDOException $e) {
    http_response_code(503);
    exit('Database unavailable: ' . htmlspecialchars($e->getMessage()));
}

$error = null;
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $name  = trim($_POST['name'] ?? '');
    $email = trim($_POST['email'] ?? '');

    if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $error = 'Please enter a name and a valid email.';
    } else {
        $stmt = $pdo->prepare('INSERT INTO users (name, email) VALUES (:name, :email)');
        $stmt->execute(['name' => $name, 'email' => $email]);
        header('Location: ' . strtok($_SERVER['REQUEST_URI'], '?'), true, 303);
        exit;
    }
}

$users = $pdo->query('SELECT id, name, email, created_at FROM users ORDER BY id DESC')->fetchAll();
$e = static fn (?string $v): string => htmlspecialchars((string) $v, ENT_QUOTES, 'UTF-8');
?>
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Users</title>
    <style>
        body { font-family: system-ui, sans-serif; max-width: 46rem; margin: 3rem auto; padding: 0 1rem; color: #222; }
        form { display: flex; gap: .5rem; flex-wrap: wrap; margin-bottom: 1.5rem; }
        input { padding: .5rem; border: 1px solid #ccc; border-radius: 6px; }
        button { padding: .5rem 1rem; border: 0; border-radius: 6px; background: #2563eb; color: #fff; cursor: pointer; }
        table { width: 100%; border-collapse: collapse; }
        th, td { text-align: left; padding: .5rem; border-bottom: 1px solid #eee; }
        .error { color: #b91c1c; }
        small { color: #666; }
    </style>
</head>
<body>
    <h1>Users</h1>
    <small>PHP <?= PHP_VERSION ?> · <?= $e($_SERVER['SERVER_SOFTWARE'] ?? 'php-fpm') ?></small>

    <?php if ($error): ?><p class="error"><?= $e($error) ?></p><?php endif; ?>

    <form method="post">
        <input name="name" placeholder="Name" required>
        <input name="email" type="email" placeholder="Email" required>
        <button type="submit">Add user</button>
    </form>

    <table>
        <thead><tr><th>#</th><th>Name</th><th>Email</th><th>Created</th></tr></thead>
        <tbody>
        <?php foreach ($users as $u): ?>
            <tr><td><?= $e((string) $u['id']) ?></td><td><?= $e($u['name']) ?></td><td><?= $e($u['email']) ?></td><td><?= $e($u['created_at']) ?></td></tr>
        <?php endforeach; ?>
        <?php if (!$users): ?><tr><td colspan="4">No users yet.</td></tr><?php endif; ?>
        </tbody>
    </table>
</body>
</html>
