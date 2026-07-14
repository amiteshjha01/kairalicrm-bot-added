import { NextRequest, NextResponse } from 'next/server'

// Routes that don't need authentication
const publicRoutes = ['/', '/access-denied']

// Routes that require authentication
const protectedRoutes = [
  '/dashboard',
  '/leads',
  '/calls',
  '/reports',
  '/performance',
  '/users',
  '/helpdesk',
  '/fms',
  '/doctor-consultation',
  '/marketing-dashboard',
  '/marketing-funnel',
  '/marketing',
  '/google-adword-reports',
  '/sales',
  '/voicecall',
  '/meetings',
  '/partners',
  '/accounts-tracker',
  '/sales-calling',
  '/new-order-fms',
]

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname

  // Skip middleware for public routes
  if (publicRoutes.includes(pathname)) {
    return NextResponse.next()
  }

  // Check if route is protected
  const isProtectedRoute = protectedRoutes.some(route => pathname.startsWith(route))

  if (isProtectedRoute) {
    // Check if user is authenticated (stored in a cookie or header)
    const user = request.cookies.get('kairali_user')?.value

    // If no user, redirect to login
    if (!user) {
      return NextResponse.redirect(new URL('/', request.url))
    }

    // Optional: Parse and verify the user has permissions
    try {
      const userData = JSON.parse(user)
      // You can add additional permission checks here if needed
    } catch (e) {
      // Invalid user data, redirect to login
      return NextResponse.redirect(new URL('/', request.url))
    }
  }

  return NextResponse.next()
}

// Configure which routes to run middleware on
export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!api|_next/static|_next/image|favicon.ico).*)',
  ],
}
