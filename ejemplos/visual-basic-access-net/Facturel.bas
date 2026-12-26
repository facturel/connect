Function PedirFactura(clave, idVenta, cuerpo)
  Dim h
  Set h = CreateObject("WinHttp.WinHttpRequest.5.1")
  h.SetTimeouts 10000, 10000, 30000, 100000
  h.Open "POST", "https://api.facturel.com.ar/v1/facturas", False
  h.SetRequestHeader "Authorization", "Bearer " & clave
  h.SetRequestHeader "Content-Type", "application/json"
  h.SetRequestHeader "Idempotency-Key", idVenta
  h.Send cuerpo
  PedirFactura = h.Status & "|" & h.ResponseText
End Function

' Texto listo para el pedido: comillas, tildes y eñes
Function Txt(s)
  Dim i, c, r
  For i = 1 To Len(s)
    c = AscW(Mid(s, i, 1)) And 65535
    If c = 34 Or c = 92 Or c < 32 Or c > 126 Then
      r = r & "\u" & Right("000" & Hex(c), 4)
    Else
      r = r & ChrW(c)
    End If
  Next
  Txt = """" & r & """"
End Function

' Importe con punto decimal. Recibe un número, nunca un texto.
' Redondea a dos decimales
Function Num(n)
  If VarType(n) = vbString Or IsEmpty(n) Or Not IsNumeric(n) Then
    Err.Raise 13, "Num", "El importe tiene que ser un número, no un texto"
  End If
  Num = Trim(Replace(CStr(Round(n, 2)), ",", "."))
End Function

' Lee un dato de la respuesta
Function Dato(respuesta, campo)
  Dim p, q
  Dato = ""
  p = InStr(respuesta, """" & campo & """:")
  If p = 0 Then Exit Function
  p = p + Len(campo) + 3
  Do While Mid(respuesta, p, 1) = " "
    p = p + 1
  Loop
  If Mid(respuesta, p, 1) = """" Then
    q = InStr(p + 1, respuesta, """")
    Dato = Replace(Mid(respuesta, p + 1, q - p - 1), "\/", "/")
  Else
    q = p
    Do While InStr(",}] ", Mid(respuesta, q, 1)) = 0
      q = q + 1
    Loop
    Dato = Mid(respuesta, p, q - p)
  End If
End Function
