// The double-click programs of the Ubuntu install folder, "VK-Nex-Setup" and "VK-Nex-Update":
// they start vknex_app.py (the windows) with the system's Python. A program, because Ubuntu's
// file manager opens a script in the text editor. Built by ci/backend/ubuntu-folder.sh.
package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"syscall"
)

func main() {
	self, err := os.Executable()
	if err == nil {
		self, err = filepath.EvalSymlinks(self)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	mode := "setup"
	if strings.Contains(strings.ToLower(filepath.Base(self)), "update") {
		mode = "update"
	}
	app := filepath.Join(filepath.Dir(self), "app", "vknex_app.py")
	err = syscall.Exec("/usr/bin/python3", []string{"python3", "-I", app, mode}, os.Environ())
	fmt.Fprintf(os.Stderr, "cannot start %s: %v\n", app, err)
	os.Exit(1)
}
