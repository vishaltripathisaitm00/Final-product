/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

// Package snmp pkg/agent/snmp/service_deadlock_test.go
package snmp

import (
	_ "embed"
	"go/ast"
	"go/parser"
	"go/token"
	"testing"
)

//go:embed service.go
var snmpServiceSource string

func TestCheckDoesNotRLockAndCallGetStatus(t *testing.T) {
	t.Helper()

	fileSet := token.NewFileSet()
	parsed, err := parser.ParseFile(fileSet, "service.go", snmpServiceSource, 0)
	if err != nil {
		t.Fatalf("parse service.go: %v", err)
	}

	var checkDecl *ast.FuncDecl
	for _, decl := range parsed.Decls {
		funcDecl, ok := decl.(*ast.FuncDecl)
		if !ok || funcDecl.Recv == nil || funcDecl.Name == nil {
			continue
		}
		if funcDecl.Name.Name == "Check" {
			checkDecl = funcDecl
			break
		}
	}

	if checkDecl == nil || checkDecl.Body == nil || len(checkDecl.Recv.List) == 0 {
		t.Fatal("Check method not found in service.go")
	}

	if len(checkDecl.Recv.List[0].Names) == 0 || checkDecl.Recv.List[0].Names[0] == nil || checkDecl.Recv.List[0].Names[0].Name == "" {
		t.Fatal("unable to determine Check receiver identifier in service.go")
	}
	receiverName := checkDecl.Recv.List[0].Names[0].Name

	var hasMuRLock bool
	var hasGetStatusCall bool

	ast.Inspect(checkDecl.Body, func(node ast.Node) bool {
		call, ok := node.(*ast.CallExpr)
		if !ok {
			return true
		}

		selector, ok := call.Fun.(*ast.SelectorExpr)
		if !ok || selector.Sel == nil {
			return true
		}

		if selector.Sel.Name == "GetStatus" {
			if recv, ok := selector.X.(*ast.Ident); ok && recv.Name == receiverName {
				hasGetStatusCall = true
			}
			return true
		}

		if selector.Sel.Name != "RLock" {
			return true
		}

		muSelector, ok := selector.X.(*ast.SelectorExpr)
		if !ok || muSelector.Sel == nil || muSelector.Sel.Name != "mu" {
			return true
		}

		if recv, ok := muSelector.X.(*ast.Ident); ok && recv.Name == receiverName {
			hasMuRLock = true
		}

		return true
	})

	if hasMuRLock && hasGetStatusCall {
		t.Fatalf("Check must not call GetStatus while holding s.mu.RLock (recursive RWMutex read locking can deadlock)")
	}
}
